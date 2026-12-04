// Fake voice for tests and machines without a voice model: a quiet sine tone (or
// silence) as long as the line would take to read, evenly paced word timings
// over it, and a "transcript" equal to the input text.
// Lets the whole pipeline (claim, loudness, upload, timing, render) run anywhere.

import { readFile } from "node:fs/promises";
import { estimateWordTimings, type TtsRequest, type TtsResult } from "@studio/video-spec";
import { ffmpeg } from "../ffmpeg";
import { sleep } from "../retry";
import { wavDurationMs, type WorkerTtsProvider } from "./types";

export type FakeTtsOptions = {
  wordsPerSecond?: number;
  /** Simulated synthesis time per line. */
  delayMs?: number;
  /** Test hook: what the fake speech-to-text "hears". Defaults to the expected text. */
  hear?: (expectedText: string, call: number) => string;
};

const VOICES = [
  { id: "tone", name: "Test tone (220 Hz)", language: "en" },
  { id: "tone-high", name: "Test tone (440 Hz)", language: "en" },
  { id: "silence", name: "Silence", language: "en" },
];

export class FakeTtsProvider implements WorkerTtsProvider {
  readonly id = "fake";
  private calls = 0;

  constructor(private readonly o: FakeTtsOptions = {}) {}

  async voices() {
    return VOICES;
  }

  async describe() {
    return "fake (sine tone with estimated word timings)";
  }

  async synthesize(req: TtsRequest, outFile: string, signal?: AbortSignal): Promise<TtsResult> {
    if (this.o.delayMs) await sleep(this.o.delayMs, signal);
    const words = req.text.trim().split(/\s+/).filter(Boolean).length;
    const seconds = Math.max(0.8, words / (this.o.wordsPerSecond ?? 2.8) + 0.2).toFixed(3);
    const src =
      req.voice.voiceId === "silence"
        ? ["-f", "lavfi", "-i", `anullsrc=r=24000:cl=mono`, "-t", seconds]
        : ["-f", "lavfi", "-i", `sine=frequency=${req.voice.voiceId === "tone-high" ? 440 : 220}:sample_rate=24000:duration=${seconds}`];
    await ffmpeg([...src, "-af", "volume=0.3", "-ac", "1", "-c:a", "pcm_s16le", outFile], signal);
    const durationMs = wavDurationMs(await readFile(outFile)) ?? Math.round(Number(seconds) * 1000);
    return { file: outFile, durationMs, contentType: "audio/wav", words: estimateWordTimings(req.text, durationMs) };
  }

  async transcribe(_file: string, expectedText: string): Promise<string | null> {
    this.calls++;
    return this.o.hear ? this.o.hear(expectedText, this.calls) : expectedText;
  }
}
