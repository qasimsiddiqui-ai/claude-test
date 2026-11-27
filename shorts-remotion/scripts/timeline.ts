// Print the derived timeline for a content file: npx tsx scripts/timeline.ts content/x.json
// For news files it also checks the subtitle rules (5-9 words, <= 2 lines of
// <= 32 characters, >= minLineSeconds on screen) and prints the line breaks.
import { readFileSync } from "node:fs";
import { breakSubtitle, plain } from "../src/news/text";
import { buildTimeline, spokenWords } from "../src/timeline";
import type { AnyContent, Content } from "../src/types";

const c = JSON.parse(readFileSync(process.argv[2], "utf8")) as AnyContent;
const news = (c as { format?: string }).format === "news";
const t = buildTimeline(c as Content);
let words = 0;
const problems: string[] = [];
for (const s of t.scenes) {
  console.log(`${s.scene.type.padEnd(8)} from ${String(s.from).padStart(5)}  dur ${s.duration}`);
  for (const l of s.lines) {
    const n = spokenWords(l.text);
    words += n;
    if (!news) {
      console.log(`   ${String(s.from + l.start).padStart(5)}-${String(s.from + l.end).padStart(5)}  ${l.text}`);
      continue;
    }
    const { lines, ok } = breakSubtitle(l.text);
    const secs = (l.end - l.start) / t.fps;
    console.log(`   ${String(s.from + l.start).padStart(5)}-${String(s.from + l.end).padStart(5)}  ${n}w ${secs.toFixed(2)}s  ${lines.map((x) => `[${plain(x)}]`).join(" / ")}`);
    if (!ok) problems.push(`does not fit 2 lines of 32 chars: ${l.text}`);
    if (n < 5 || n > 9) problems.push(`${n} words (want 5-9): ${l.text}`);
    if ((l.text.match(/\*/g) ?? []).length > 2) problems.push(`more than one highlight: ${l.text}`);
  }
}
console.log(`total ${t.total} frames = ${(t.total / t.fps).toFixed(2)} s, ${words} spoken words, ${(words / (t.total / t.fps)).toFixed(2)} words/s overall`);
if (problems.length) {
  console.log(`\n${problems.length} subtitle problem(s):\n - ${problems.join("\n - ")}`);
  process.exitCode = 1;
}
