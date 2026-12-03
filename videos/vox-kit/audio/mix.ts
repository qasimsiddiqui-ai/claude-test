// Builds the final soundtrack from the timeline: VO clips placed at their line
// times and loudness-normalised (ffmpeg loudnorm, two passes, linear) to the
// target LUFS, plus the generated bed (ducked under the VO) and SFX.
// Node-only; run with `npx tsx`. Requires ffmpeg on PATH.

import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Timeline } from "../timeline";
import { readWav, resample, writeWav } from "./wav";
import { renderSfx, softLimit, synthBed, type BedOptions, type Sfx } from "./synth";

export type MixOptions = {
  timeline: Timeline;
  /** Folder that holds the line WAVs named in timeline lines' `file`. */
  voDir: string;
  out: string; // final stereo WAV
  workDir: string;
  sfx: Sfx[];
  bed?: Partial<BedOptions>;
  voLufs?: number; // default -16
  sr?: number;
};

const loudnorm = (inPath: string, outPath: string, target: number) => {
  const f1 = `loudnorm=I=${target}:TP=-1.5:LRA=11:print_format=json`;
  // the measurement JSON is printed on stderr
  const log = execFileSync("bash", ["-c", `ffmpeg -hide_banner -nostats -y -i "$1" -af "$2" -f null - 2>&1 >/dev/null`, "_", inPath, f1], { encoding: "utf8" });
  const m = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  const f2 = `loudnorm=I=${target}:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  execFileSync("ffmpeg", ["-hide_banner", "-nostats", "-loglevel", "error", "-y", "-i", inPath, "-af", f2, "-ar", "48000", "-c:a", "pcm_f32le", outPath]);
  return m as Record<string, string>;
};

export const mixSoundtrack = (o: MixOptions) => {
  const sr = o.sr ?? 48000;
  const tl = o.timeline;
  const n = Math.ceil(tl.total * sr);
  mkdirSync(o.workDir, { recursive: true });
  mkdirSync(dirname(o.out), { recursive: true });

  // 1. VO stem
  const vo = new Float32Array(n);
  for (const line of tl.lines) {
    const w = readWav(join(o.voDir, line.file.split("/").pop()!));
    const x = resample(w.channels[0], w.sr, sr);
    const i0 = Math.round(line.t0 * sr);
    for (let i = 0; i < x.length && i0 + i < n; i++) vo[i0 + i] += x[i];
  }
  const rawPath = join(o.workDir, "vo-raw.wav");
  const normPath = join(o.workDir, "vo-norm.wav");
  // measured as stereo (L = R), so the target is the loudness of the final stereo mix
  writeWav(rawPath, sr, [vo, vo], true);
  const measured = loudnorm(rawPath, normPath, o.voLufs ?? -16);
  const voN = readWav(normPath).channels[0];

  // 2. bed + SFX
  const [bL, bR] = synthBed({
    sr,
    duration: tl.total,
    voice: tl.lines.map((l) => [l.t0, l.t1] as [number, number]),
    ...o.bed,
  });
  const [sL, sR] = renderSfx(sr, tl.total, o.sfx);

  writeWav(join(o.workDir, "music-sfx.wav"), sr, [bL.map((v, i) => v + sL[i]), bR.map((v, i) => v + sR[i])], true);

  // 3. sum + limit
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = voN[i] ?? 0;
    L[i] = v + bL[i] + sL[i];
    R[i] = v + bR[i] + sR[i];
  }
  softLimit(L, 0.93, 0.82);
  softLimit(R, 0.93, 0.82);
  writeWav(o.out, sr, [L, R], false);
  return { voMeasured: measured };
};
