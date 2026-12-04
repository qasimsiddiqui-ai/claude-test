// Writes out/vo-lines.txt: the example's lines, one per line, in the order the
// Kokoro `say` CLI voices them (line-01.wav … and timings.json).
//   npx tsx videos/pilots/paper/vo-lines.ts [size]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { paperStyle as pp } from "@studio/formats";
const here = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(path.join(here, "out"), { recursive: true });
const spec = pp.paperExample("9:16");
const lines = spec.scenes.flatMap((s) => s.lines.map((l) => l.text.replace(/\*/g, "").replace(/ /g, " ")));
writeFileSync(path.join(here, "out", "vo-lines.txt"), lines.join("\n") + "\n");
console.log(`${lines.length} lines`);
