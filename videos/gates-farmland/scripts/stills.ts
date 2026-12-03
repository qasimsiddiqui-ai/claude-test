// Renders stills at the given times (seconds) with one bundle and one browser,
// then a contact sheet. Usage (from this folder, under the render lock):
//   npx tsx scripts/stills.ts <outDir> [--scale 0.5] t1 t2 ...
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const outDir = resolve(args.shift()!);
let scale = 0.5;
const si = args.indexOf("--scale");
if (si >= 0) {
  scale = Number(args[si + 1]);
  args.splice(si, 2);
}
const times = args.map(Number);
mkdirSync(outDir, { recursive: true });

const main = async () => {
  const serveUrl = await bundle({ entryPoint: resolve("src/index.ts"), publicDir: resolve("public") });
  const browser = await openBrowser("chrome", { chromiumOptions: { gl: "swangle" } });
  const comp = await selectComposition({ serveUrl, id: "GatesFarmland", puppeteerInstance: browser, chromiumOptions: { gl: "swangle" } });
  const files: string[] = [];
  for (const t of times) {
    const frame = Math.min(comp.durationInFrames - 1, Math.round(t * comp.fps));
    const output = join(outDir, `t${t.toFixed(2)}.jpg`);
    const t0 = Date.now();
    await renderStill({ serveUrl, composition: comp, frame, output, imageFormat: "jpeg", jpegQuality: 85, scale, puppeteerInstance: browser, chromiumOptions: { gl: "swangle" } });
    console.log(`${t}s (frame ${frame}) -> ${output} in ${Date.now() - t0} ms`);
    files.push(output);
  }
  await browser.close({ silent: true });
  // contact sheet: 4 per row
  if (files.length > 1) {
    const cols = Math.min(4, files.length);
    const rows = Math.ceil(files.length / cols);
    const inputs = files.flatMap((f) => ["-i", f]);
    const w = Math.round(1080 * scale);
    const h = Math.round(1920 * scale);
    const layout = files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join("|");
    const pads = files.length < cols * rows ? "" : "";
    execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", `xstack=inputs=${files.length}:layout=${layout}:fill=black${pads},scale=iw/2:-1`, join(outDir, "sheet.jpg")]);
    console.log(join(outDir, "sheet.jpg"));
  }
};
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
