// Stills of every block of the Paper example in one size, with the real
// renderer, plus a contact sheet: one frame per scene at `--at` (0..1 of the
// scene, default 0.85: every element has landed) and optionally more.
//
//   nice -n 19 flock <lock> npx tsx videos/pilots/paper/stills.ts --size 9:16 [--at 0.85] [--at2 0.3]
//
// Output: videos/pilots/paper/out/stills-<size>/ and out/sheet-<size>.png (gitignored).

import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { paperStyle as pp, validateSpec } from "@studio/formats";
import { buildTimeline, isSize, type Size } from "@studio/video-spec";
import { createRemotionRenderer } from "../../../packages/renderer-remotion/src/index";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, "../../../packages/renderer-remotion/fixtures");
const { values: opt } = parseArgs({ options: { size: { type: "string" }, at: { type: "string" }, at2: { type: "string" }, spec: { type: "string" } } });
const size = (opt.size ?? "9:16") as Size;
if (!isSize(size)) throw new Error("--size 9:16 | 16:9 | 1:1");
const spec = validateSpec(pp.paperExample(size)).spec as pp.PaperSpec;
const timeline = buildTimeline(spec);
const schedule = pp.buildSchedule(spec, timeline);
const fracs = [Number(opt.at ?? 0.85), ...(opt.at2 ? [Number(opt.at2)] : [])];
const frames = schedule.scenes.flatMap((s) => fracs.map((f) => Math.min(s.end - 1, Math.round(s.start + (s.end - s.start) * f))));
const outDir = path.join(here, "out", `stills-${size.replace(":", "x")}`);
mkdirSync(outDir, { recursive: true });

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
const server = await new Promise<{ base: string; close: () => void }>((resolve) => {
  const s = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname).slice(1);
    const file = path.join(fixtures, rel);
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (rel.includes("..") || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  s.listen(0, "127.0.0.1", () => resolve({ base: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, close: () => s.close() }));
});
const renderer = createRemotionRenderer({ gl: "swangle", concurrency: 1, logLevel: "error" });
try {
  const assets = Object.fromEntries(readdirSync(fixtures).filter((f) => f !== "CREDITS.md").map((f) => [f.replace(/\.[^.]+$/, ""), `${server.base}/${f}`]));
  const t0 = Date.now();
  const stills = await renderer.stills({ spec, assets, audio: {}, outDir, quality: "draft" }, frames);
  console.log(`${size}: ${stills.length} stills in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${(timeline.totalFrames / timeline.fps).toFixed(1)} s video`);
  const cols = size === "9:16" ? 7 : size === "1:1" ? 5 : 4;
  const sheet = path.join(here, "out", `sheet-${size.replace(":", "x")}.png`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-pattern_type", "glob", "-i", path.join(outDir, "still-*.png"), "-vf", `scale=${size === "16:9" ? 640 : 360}:-1,tile=${cols}x${Math.ceil(stills.length / cols)}:padding=6:color=white`, "-frames:v", "1", sheet]);
  console.log(sheet);
} finally {
  server.close();
  await renderer.close?.();
}
