// Caption display: the TTS words carry no punctuation, so each word is shown
// as the matching token of the line text (with its comma or full stop); then
// spelled-out numbers are shown as figures.

import type { CaptionOverride } from "../../vox-kit/Captions";
import { T } from "./timeline";

const NUMBERS: CaptionOverride[] = [
  { line: 1, from: 4, count: 2, text: "7%." },
  { line: 3, from: 7, count: 2, text: "2022." },
  { line: 4, from: 8, count: 4, text: "$300 billion" },
  { line: 6, from: 5, count: 2, text: "1,000" },
  { line: 6, from: 10, count: 2, text: "2022" },
  { line: 6, from: 13, count: 2, text: "2024:" },
  { line: 7, from: 8, count: 5, text: "$5,600." },
  { line: 8, from: 3, count: 6, text: "$3,660:" },
  { line: 9, from: 7, count: 1, text: "24" },
  { line: 10, from: 1, count: 6, text: "2,435" },
  { line: 10, from: 9, count: 2, text: "8%" },
  { line: 13, from: 6, count: 2, text: "700" },
  { line: 15, from: 3, count: 2, text: "2025," },
];

const covered = (line: number, i: number) => NUMBERS.some((o) => o.line === line && i >= o.from && i < o.from + o.count);

const PUNCT: CaptionOverride[] = T.lines.flatMap((l) => {
  const toks = l.text.split(/\s+/).filter(Boolean);
  if (toks.length !== l.words.length) return [];
  return toks.flatMap((tok, i) => (tok !== l.words[i].word && !covered(l.index, i) ? [{ line: l.index, from: i, count: 1, text: tok }] : []));
});

export const CAPTION_OVERRIDES: CaptionOverride[] = [...NUMBERS, ...PUNCT];
