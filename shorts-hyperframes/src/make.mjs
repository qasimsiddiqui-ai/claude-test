#!/usr/bin/env node
// One command from a content file to an MP4:
//   node src/make.mjs content.json                 build + check + render to the file's "output"
//   node src/make.mjs content.json --snapshot 1,5  build + stills only (no render)
//   node src/make.mjs content.json --build-only    write the HyperFrames project and stop
// Options: --out <file.mp4>  --quality draft|looks|delivery (default delivery)  --workers <n>  --crf <n>
// The HyperFrames CLI is taken from $HF_BIN, else ~/.local/share/hyperframes-syslibs/hf, else `npx hyperframes`.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? dflt : args[i + 1];
};
const flag = (name) => args.includes(`--${name}`);
const VALUE_OPTS = new Set(["--out", "--quality", "--workers", "--snapshot", "--crf"]);
const positional = args.filter((a, i) => !a.startsWith("--") && !VALUE_OPTS.has(args[i - 1]));
const contentPath = path.resolve(positional[0] ?? path.join(projectRoot, "content.json"));

const content = JSON.parse(fs.readFileSync(contentPath, "utf8"));
content.__source = path.relative(projectRoot, contentPath);
content.__dir = path.dirname(contentPath); // images are looked up relative to the data file
const buildDir = path.join(projectRoot, "build", content.id);
fs.mkdirSync(buildDir, { recursive: true });

const { timing, words } = build(content, { projectRoot, outDir: buildDir });
console.log(`built ${path.relative(projectRoot, buildDir)}: ${timing.total}s, ${timing.scenes.length} scenes, ${words} words, ${timing.captions.length} caption groups`);
for (const s of timing.scenes) console.log(`  ${(s.type ? `${s.id} ${s.type}` : s.id).padEnd(14)} ${s.start.toFixed(2).padStart(6)} → ${s.end.toFixed(2).padStart(6)}`);
if (flag("build-only")) process.exit(0);

const defaultHf = path.join(os.homedir(), ".local/share/hyperframes-syslibs/hf");
const hfBin = process.env.HF_BIN ?? (fs.existsSync(defaultHf) ? defaultHf : null);
const hf = (cmdArgs) => {
  const [cmd, pre] = hfBin ? [hfBin, []] : ["npx", ["--yes", "hyperframes"]];
  console.log(`$ hyperframes ${cmdArgs.join(" ")}`);
  const r = spawnSync(cmd, [...pre, ...cmdArgs], { cwd: buildDir, stdio: "inherit" });
  return r.status ?? 1;
};

if (hf(["lint"]) !== 0) {
  console.error("lint failed: fix the generator or the content file");
  process.exit(1);
}

const snap = opt("snapshot", null);
if (snap) {
  const outSnap = path.join(projectRoot, "build", `${content.id}-snapshots`);
  process.exit(hf(["snapshot", "--at", snap, "--no-end", "-o", outSnap]));
}

const out = path.resolve(projectRoot, opt("out", content.output ?? `out/${content.id}.mp4`));
fs.mkdirSync(path.dirname(out), { recursive: true });
const t0 = Date.now();
const renderArgs = ["render", "-o", out, "--quality", opt("quality", "delivery"), "--fps", String(content.format?.fps ?? 30)];
// Encoder and capture settings may come from the data file: "render": { "crf", "maxBitrate", "workers", "lowMemory" }.
// The CLI defaults (delivery quality, low-memory mode on machines with <= 8 GB) gave a 38.8 MB file in 7 min.
const rc = content.render ?? {};
if (opt("crf", rc.crf) != null) renderArgs.push("--crf", String(opt("crf", rc.crf)));
if (rc.maxBitrate) renderArgs.push("--max-bitrate", rc.maxBitrate);
if (opt("workers", rc.workers) != null) renderArgs.push("--workers", String(opt("workers", rc.workers)));
if (rc.lowMemory === false) renderArgs.push("--no-low-memory-mode");
const code = hf(renderArgs);
console.log(`render ${code === 0 ? "done" : "FAILED"} in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${path.relative(projectRoot, out)}`);
process.exit(code);
