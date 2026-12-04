// Renders a style's example with the real adapter, using the fixture assets
// served by a tiny local HTTP server. For checking the renderer by eye.
//
//   npx tsx packages/renderer-remotion/scripts/render-example.ts paper
//   npx tsx packages/renderer-remotion/scripts/render-example.ts all
//   npx tsx packages/renderer-remotion/scripts/render-example.ts pixel-machine --frames 0,120,400
//   npx tsx packages/renderer-remotion/scripts/render-example.ts pixel-machine --video     # + draft MP4
//   npx tsx packages/renderer-remotion/scripts/render-example.ts paper --video --audio     # + tone clip per line
//   ... --final     full resolution stills / final-quality video instead of draft
//   ... --spec my.json   render this spec instead of the style's example (output: out/<style>-<file name>/)
//   ... --size 16:9      render the example in another size (9:16, 16:9, 1:1; output: out/<style>-16x9/)
//   ... --asset pixel-padlock   stills of one fixture asset alone in the style (assembled and exploded)
//   paper --asset paper-vault   (Paper: a data table, SVG or image fixture; the kind comes from the file)
//   ... --gl swangle   Chromium GL backend (default: $STUDIO_CHROMIUM_GL, else "angle").
//                      Pixel Machine and Paper's maps and objects need WebGL: use swangle on a machine without a GPU.
//
// Output: packages/renderer-remotion/out/<style>/ (stills, draft.mp4, audio/).
// Headless Chrome's system libraries and ffmpeg come from the OS (see apps/worker/README.md).
// Overrides: $STUDIO_CHROMIUM_LIBS (extra library folder), $FFMPEG_DIR (folder with ffmpeg/ffprobe).

import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { getStyle, listStyles, validateSpec } from "@studio/formats";
import { buildTimeline, clipTimelineOptions, isSize, scriptLines, SIZE_DIMENSIONS, type VideoSpec } from "@studio/video-spec";
import { createRemotionRenderer, parseChromiumGl } from "../src/index";

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = path.join(pkg, "fixtures");
const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    frames: { type: "string" },
    gl: { type: "string" },
    spec: { type: "string" },
    video: { type: "boolean" },
    audio: { type: "boolean" },
    final: { type: "boolean" },
    size: { type: "string" },
    asset: { type: "string" },
  },
});

/** What to render: a spec file, or the example of one style (or of all). */
const jobs = (): { name: string; spec: VideoSpec; outDir: string }[] => {
  if (opt.spec) {
    const v = validateSpec(JSON.parse(readFileSync(opt.spec, "utf8")), { fillIds: true });
    for (const i of v.issues) console.log(`  spec ${i.severity} ${i.code}: ${i.message}`);
    if (!v.spec) throw new Error(`${opt.spec} is not a valid spec`);
    return [{ name: opt.spec, spec: v.spec, outDir: path.join(pkg, "out", `${v.spec.format.id}-${path.basename(opt.spec).replace(/\.json$/, "")}`) }];
  }
  const target = positionals[0] ?? "all";
  if (opt.size && !isSize(opt.size)) throw new Error(`--size must be 9:16, 16:9 or 1:1`);
  return (target === "all" ? listStyles().map((f) => f.id) : [target]).map((id) => {
    const style = getStyle(id);
    if (!style) throw new Error(`Unknown style ${id}`);
    if (opt.size && isSize(opt.size)) {
      const spec = { ...style.example, meta: { ...style.example.meta, ...SIZE_DIMENSIONS[opt.size] } };
      return { name: `${id} ${opt.size}`, spec, outDir: path.join(pkg, "out", `${id}-${opt.size.replace(":", "x")}`) };
    }
    return { name: id, spec: style.example, outDir: path.join(pkg, "out", id) };
  });
};

const libs = process.env.STUDIO_CHROMIUM_LIBS;
const ffDir = process.env.FFMPEG_DIR;
const ff = (bin: string) => (ffDir && existsSync(path.join(ffDir, bin)) ? path.join(ffDir, bin) : bin);

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".json": "application/json" };

/** Static server over several roots (first match wins), with CORS and Range support. */
const serve = (roots: string[]) =>
  new Promise<{ base: string; close: () => void }>((resolve) => {
    const server = createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname).replace(/^\/+/, "");
      const file = roots.map((r) => path.join(r, rel)).find((f) => !rel.includes("..") && existsSync(f) && statSync(f).isFile());
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Accept-Ranges", "bytes");
      if (!file) return res.writeHead(404).end();
      const size = statSync(file).size;
      const type = TYPES[path.extname(file)] ?? "application/octet-stream";
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
      if (m) {
        const start = m[1] ? Number(m[1]) : size - Number(m[2]);
        const end = m[1] && m[2] ? Number(m[2]) : size - 1;
        res.writeHead(206, { "Content-Type": type, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}` });
        if (req.method === "HEAD") return res.end();
        return createReadStream(file, { start, end }).pipe(res);
      }
      res.writeHead(200, { "Content-Type": type, "Content-Length": size });
      if (req.method === "HEAD") return res.end();
      createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ base: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });

/** One tone clip per script line, 1.2-3.2 s, a different pitch each, as WAV. */
const makeAudio = (spec: VideoSpec, dir: string, base: string) => {
  mkdirSync(dir, { recursive: true });
  const audio: Record<string, { url: string; durationMs: number }> = {};
  scriptLines(spec).forEach((l, i) => {
    const seconds = 1.2 + ((i * 7) % 11) / 5; // 1.2 .. 3.2 s, deterministic
    const freq = 330 + ((i * 55) % 550);
    const file = path.join(dir, `${l.lineId}.wav`);
    execFileSync(ff("ffmpeg"), ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=${freq}:sample_rate=48000:duration=${seconds}`, "-ac", "1", file]);
    const durationMs = Math.round(Number(execFileSync(ff("ffprobe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim()) * 1000);
    audio[l.lineId] = { url: `${base}/audio/${l.lineId}.wav`, durationMs };
  });
  return audio;
};

const main = async () => {
  const gl = parseChromiumGl(opt.gl);
  const renderer = createRemotionRenderer({ chromiumLibPath: libs, gl, concurrency: 1, logLevel: "error", onBundleProgress: (p) => p === 1 && console.log("bundled") });
  try {
    if (opt.asset) {
      const style = getStyle(positionals[0] ?? "pixel-machine");
      if (!style?.assets?.length) throw new Error(`Style ${positionals[0]} takes no assets`);
      const size = opt.size && isSize(opt.size) ? opt.size : "9:16";
      const outDir = path.join(pkg, "out", `asset-${opt.asset}-${size.replace(":", "x")}`);
      const file = readdirSync(fixtures).find((f) => f.replace(/\.[^.]+$/, "") === opt.asset);
      if (!file) throw new Error(`No fixture named ${opt.asset}`);
      const ext = path.extname(file);
      const kind = style.id === "paper" ? (ext === ".svg" ? "svg" : ext === ".json" ? "data" : "image") : ext === ".svg" ? "svg" : style.assets[0]!.kind;
      const server = await serve([fixtures]);
      try {
        const t0 = Date.now();
        const stills = await renderer.assetStills!({ style: { id: style.id, version: style.version }, size, kind, url: `${server.base}/${file}`, outDir, name: opt.asset, credit: kind === "image" ? "Render: Shorts Studio (own work), CC0" : undefined });
        console.log(`asset ${opt.asset} in ${((Date.now() - t0) / 1000).toFixed(1)} s:`);
        for (const s of stills) console.log(`  ${s.view}: ${s.file}`);
      } finally {
        server.close();
      }
      return;
    }
    for (const { name, spec, outDir } of jobs()) {
      const audioDir = path.join(outDir, "audio");
      const server = await serve([fixtures, outDir]);
      try {
        const assets = Object.fromEntries(readdirSync(fixtures).filter((f) => f !== "CREDITS.md").map((f) => [f.replace(/\.[^.]+$/, ""), `${server.base}/${f}`]));
        const audio = opt.audio ? makeAudio(spec, audioDir, server.base) : {};
        const quality = opt.final ? "final" : "draft";
        const input = { spec, assets, audio, outDir, quality } as const;
        const t = buildTimeline(spec, clipTimelineOptions(audio));
        console.log(`${name}: ${t.totalFrames} frames (${(t.totalFrames / t.fps).toFixed(2)} s), ${Object.keys(audio).length} audio clips`);
        for (const i of renderer.check(spec)) console.log(`  check ${i.severity} ${i.code}: ${i.message}`);
        const frames = opt.frames?.split(",").map(Number);
        const t0 = Date.now();
        const stills = await renderer.stills(input, frames);
        console.log(`  ${stills.length} stills in ${((Date.now() - t0) / 1000).toFixed(1)} s:`);
        for (const s of stills) console.log(`    frame ${s.frame}: ${s.file}`);
        if (opt.video) {
          const t1 = Date.now();
          let last = -1;
          const out = await renderer.render(input, (p) => {
            const pct = Math.floor(p * 10) * 10;
            if (pct !== last) process.stdout.write(`${(last = pct)}% `);
          });
          console.log(`\n  video in ${((Date.now() - t1) / 1000).toFixed(1)} s: ${JSON.stringify(out)}`);
        }
      } finally {
        server.close();
      }
    }
  } finally {
    await renderer.close?.();
  }
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
