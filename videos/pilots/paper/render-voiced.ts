// Renders the Paper example with real Kokoro voice clips (out/vo: line-NN.wav
// and timings.json from the `say` CLI, in the example's line order) through the
// real adapter: picture, captions on the measured words, the generated bed and
// effects mixed under the voice at -16 LUFS.
//
//   nice -n 19 flock <lock> npx tsx videos/pilots/paper/render-voiced.ts [--size 9:16] [--draft] [--frames 10,200]
//
// Output: videos/pilots/paper/out/paper-example-<size>.mp4 (gitignored).

import { copyFileSync, createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { paperStyle as pp, validateSpec } from "@studio/formats";
import { buildTimeline, clipTimelineOptions, isSize, scriptLines, type RenderClip, type Size } from "@studio/video-spec";
import { createRemotionRenderer } from "../../../packages/renderer-remotion/src/index";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, "../../../packages/renderer-remotion/fixtures");
const voDir = path.join(here, "out", "vo");
const { values: opt } = parseArgs({ options: { size: { type: "string" }, draft: { type: "boolean" }, frames: { type: "string" } } });
const size = (opt.size ?? "9:16") as Size;
if (!isSize(size)) throw new Error("--size 9:16 | 16:9 | 1:1");
const spec = validateSpec(pp.paperExample(size)).spec!;
const timings = JSON.parse(readFileSync(path.join(voDir, "timings.json"), "utf8")) as { file: string; durationMs: number; words: { word: string; startMs: number; endMs: number }[] }[];
const lines = scriptLines(spec);
if (timings.length !== lines.length) throw new Error(`${timings.length} clips for ${lines.length} lines`);

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".wav": "audio/wav" };
const server = await new Promise<{ base: string; close: () => void }>((resolve) => {
  const s = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname).slice(1);
    const file = [path.join(fixtures, rel), path.join(voDir, rel)].find((f) => !rel.includes("..") && existsSync(f) && statSync(f).isFile());
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Content-Length": statSync(file).size });
    createReadStream(file).pipe(res);
  });
  s.listen(0, "127.0.0.1", () => resolve({ base: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, close: () => s.close() }));
});
const renderer = createRemotionRenderer({ gl: "swangle", concurrency: 1, logLevel: "error" });
try {
  const assets = Object.fromEntries(readdirSync(fixtures).filter((f) => f !== "CREDITS.md").map((f) => [f.replace(/\.[^.]+$/, ""), `${server.base}/${f}`]));
  const audio: Record<string, RenderClip> = Object.fromEntries(lines.map((l, i) => [l.lineId, { url: `${server.base}/${path.basename(timings[i]!.file)}`, durationMs: timings[i]!.durationMs, words: timings[i]!.words }]));
  const t = buildTimeline(spec, clipTimelineOptions(audio));
  const outDir = path.join(here, "out", `voiced-${size.replace(":", "x")}`);
  console.log(`${size}: ${t.totalFrames} frames, ${(t.totalFrames / t.fps).toFixed(1)} s`);
  const input = { spec, assets, audio, outDir, quality: opt.draft ? ("draft" as const) : ("final" as const) };
  if (opt.frames) {
    const stills = await renderer.stills(input, opt.frames.split(",").map(Number));
    for (const s of stills) console.log(s.file);
  } else {
    const t0 = Date.now();
    let last = -1;
    const out = await renderer.render(input, (p) => {
      const pct = Math.floor(p * 20) * 5;
      if (pct !== last) process.stdout.write(`${(last = pct)}% `);
    });
    const dest = path.join(here, "out", `paper-example-${size.replace(":", "x")}${opt.draft ? "-draft" : ""}.mp4`);
    copyFileSync(out.file, dest);
    console.log(`\n${dest} in ${((Date.now() - t0) / 60000).toFixed(1)} min: ${JSON.stringify({ ...out, file: undefined })}`);
  }
} finally {
  server.close();
  await renderer.close?.();
}
