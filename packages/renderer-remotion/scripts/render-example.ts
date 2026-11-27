// Renders a format's example with the real adapter, using the fixture images
// served by a tiny local HTTP server. For checking the renderer by eye.
//
//   npx tsx packages/renderer-remotion/scripts/render-example.ts news
//   npx tsx packages/renderer-remotion/scripts/render-example.ts all
//   npx tsx packages/renderer-remotion/scripts/render-example.ts listicle --frames 0,120,400
//   npx tsx packages/renderer-remotion/scripts/render-example.ts versus --video            # + draft MP4
//   npx tsx packages/renderer-remotion/scripts/render-example.ts news --video --audio      # + tone clip per line
//   ... --final     full resolution stills / final-quality video instead of draft
//
// Output: packages/renderer-remotion/out/<format>/ (stills, draft.mp4, audio/).
// Headless Chrome on the dev machine needs extra libraries: the script uses
// $STUDIO_CHROMIUM_LIBS, else ~/.local/share/hyperframes-syslibs/usr/lib/x86_64-linux-gnu if present.
// ffmpeg/ffprobe for --audio: $FFMPEG_DIR, else ~/.local/share/hyperframes-syslibs/bin, else PATH.

import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getFormat, listFormats } from "@studio/formats";
import { buildTimeline, scriptLines, type VideoSpec } from "@studio/video-spec";
import { createRemotionRenderer } from "../src/index";

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = path.join(pkg, "fixtures");
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const target = args.find((a) => !a.startsWith("--") && a !== value("frames")) ?? "all";
const ids = target === "all" ? listFormats().map((f) => f.id) : [target];

const home = os.homedir();
const libs = process.env.STUDIO_CHROMIUM_LIBS ?? path.join(home, ".local/share/hyperframes-syslibs/usr/lib/x86_64-linux-gnu");
const ffDir = process.env.FFMPEG_DIR ?? path.join(home, ".local/share/hyperframes-syslibs/bin");
const ff = (bin: string) => (existsSync(path.join(ffDir, bin)) ? path.join(ffDir, bin) : bin);

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".wav": "audio/wav", ".mp3": "audio/mpeg" };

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
  const renderer = createRemotionRenderer({ chromiumLibPath: libs, logLevel: "error", onBundleProgress: (p) => p === 1 && console.log("bundled") });
  try {
    for (const id of ids) {
      const format = getFormat(id);
      if (!format) throw new Error(`Unknown format ${id}`);
      const spec = format.example;
      const outDir = path.join(pkg, "out", id);
      const audioDir = path.join(outDir, "audio");
      const server = await serve([fixtures, outDir]);
      try {
        const assets = Object.fromEntries(readdirSync(fixtures).filter((f) => f !== "CREDITS.md").map((f) => [f.replace(/\.[^.]+$/, ""), `${server.base}/${f}`]));
        const audio = flag("audio") ? makeAudio(spec, audioDir, server.base) : {};
        const quality = flag("final") ? "final" : "draft";
        const input = { spec, assets, audio, outDir, quality } as const;
        const t = buildTimeline(spec, { lineDurationsMs: Object.fromEntries(Object.entries(audio).map(([k, a]) => [k, a.durationMs])) });
        console.log(`${id}: ${t.totalFrames} frames (${(t.totalFrames / t.fps).toFixed(2)} s), ${Object.keys(audio).length} audio clips`);
        for (const i of renderer.check(spec)) console.log(`  check ${i.severity} ${i.code}: ${i.message}`);
        const frames = value("frames")?.split(",").map(Number);
        const t0 = Date.now();
        const stills = await renderer.stills(input, frames);
        console.log(`  ${stills.length} stills in ${((Date.now() - t0) / 1000).toFixed(1)} s:`);
        for (const s of stills) console.log(`    frame ${s.frame}: ${s.file}`);
        if (flag("video")) {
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
