// tts job: one clip per line. Synthesize, listen back (speech-to-text), retry a
// line whose transcript drifts from the text, normalise loudness, measure, upload.
// Every clip carries one timing per spoken word of its line: the provider's,
// matched to the line's words, or estimated at the clip's pace when it has none.

import path from "node:path";
import type { TtsPayload, JobResult } from "@studio/contracts";
import { alignWordTimings, type WordTiming } from "@studio/video-spec";
import { normaliseToM4a, probe } from "../ffmpeg";
import { transcriptScore } from "../similarity";
import { JobError, type JobContext } from "./context";

/** Extra attempts for a line whose transcript scores below minTranscriptScore. */
export const TTS_LINE_RETRIES = 2;

type Attempt = { file: string; transcript: string | null; score: number | undefined; words: WordTiming[] | undefined };

export async function runTts(ctx: JobContext, payload: TtsPayload): Promise<JobResult> {
  const { tts, log, signal } = ctx;
  const voices = await tts.voices(); // also lets the HTTP provider learn its engine id
  if (payload.voice.provider !== tts.id) {
    if (tts.id === "fake") {
      log.warn("fake TTS provider standing in for another provider", { requested: payload.voice.provider });
    } else {
      throw new JobError(
        `voice provider "${payload.voice.provider}" is not available on this worker (it runs "${tts.id}")`,
        false,
      );
    }
  } else if (voices.length > 0 && !voices.some((v) => v.id === payload.voice.voiceId)) {
    throw new JobError(
      `voice "${payload.voice.voiceId}" not found on ${tts.id} (available: ${voices.map((v) => v.id).slice(0, 20).join(", ")})`,
      false,
    );
  }

  const clips: Extract<JobResult, { type: "tts" }>["clips"] = [];
  const n = payload.lines.length;
  for (const [i, line] of payload.lines.entries()) {
    signal.throwIfAborted();
    const llog = log.child(`line ${line.lineId}`);
    ctx.progress(i / n, `voice ${i + 1}/${n}`);
    const safeId = line.lineId.replace(/[^\w.-]/g, "_");

    let best: Attempt | undefined;
    for (let attempt = 1; attempt <= 1 + TTS_LINE_RETRIES; attempt++) {
      const raw = path.join(ctx.workDir, `${safeId}.${attempt}.wav`);
      const started = Date.now();
      const made = await tts.synthesize({ lineId: line.lineId, text: line.text, voice: payload.voice }, raw, signal);
      const transcript = await tts.transcribe(raw, line.text, signal);
      const score = transcript === null ? undefined : transcriptScore(line.text, transcript);
      llog.info("synthesized", { attempt, ms: Date.now() - started, score, transcript: score !== undefined && score < 1 ? transcript : undefined });
      if (!best || (score ?? 1) > (best.score ?? 1)) best = { file: raw, transcript, score, words: made.words };
      if (score === undefined || score >= payload.minTranscriptScore) break;
      if (attempt <= TTS_LINE_RETRIES) llog.warn("transcript below threshold, regenerating", { score, min: payload.minTranscriptScore });
    }
    if (best!.score !== undefined && best!.score < payload.minTranscriptScore) {
      llog.warn("keeping best attempt below threshold; the app should flag it", { score: best!.score });
    }

    const m4a = path.join(ctx.workDir, `${safeId}.m4a`);
    await normaliseToM4a(best!.file, m4a, signal);
    const facts = await probe(m4a, signal);
    const durationMs = Math.round(facts.durationSec * 1000);
    if (durationMs <= 0) throw new JobError(`clip for line ${line.lineId} has no duration`, true);

    const assetId = await ctx.upload(m4a, {
      kind: "audio",
      contentType: "audio/mp4",
      filename: `${safeId}.m4a`,
      lineId: line.lineId,
      durationMs,
      inputHash: line.inputHash,
    });
    const words = alignWordTimings(line.text, best!.words, durationMs);
    if (!best!.words?.length) llog.debug("no word timings from the provider; estimated at the clip's pace");
    clips.push({
      lineId: line.lineId,
      assetId,
      durationMs,
      inputHash: line.inputHash,
      words,
      ...(best!.transcript !== null ? { transcript: best!.transcript.slice(0, 2000) } : {}),
      ...(best!.score !== undefined ? { transcriptScore: best!.score } : {}),
    });
  }
  ctx.progress(1, `voice ${n}/${n}`);
  return { type: "tts", clips };
}
