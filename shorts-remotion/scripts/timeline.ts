// Print the derived timeline for a content file: npx tsx scripts/timeline.ts content/x.json
import { readFileSync } from "node:fs";
import { buildTimeline, spokenWords } from "../src/timeline";
import type { Content } from "../src/types";

const c = JSON.parse(readFileSync(process.argv[2], "utf8")) as Content;
const t = buildTimeline(c);
let words = 0;
for (const s of t.scenes) {
  console.log(`${s.scene.type.padEnd(8)} from ${String(s.from).padStart(5)}  dur ${s.duration}`);
  for (const l of s.lines) {
    words += spokenWords(l.text);
    console.log(`   ${String(s.from + l.start).padStart(5)}-${String(s.from + l.end).padStart(5)}  ${l.text}`);
  }
}
console.log(`total ${t.total} frames = ${(t.total / t.fps).toFixed(2)} s, ${words} spoken words, ${(words / (t.total / t.fps)).toFixed(2)} words/s overall`);
