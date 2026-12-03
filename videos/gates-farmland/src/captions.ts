// Caption display overrides: numbers the narrator spells out are shown as
// figures (word indices are from public/vo/timings.json).

import type { CaptionOverride } from "../../vox-kit/Captions";

export const CAPTION_OVERRIDES: CaptionOverride[] = [
  { line: 1, from: 1, count: 2, text: "2021," },
  { line: 7, from: 5, count: 4, text: "275,000" },
  { line: 7, from: 13, count: 1, text: "17" },
  { line: 10, from: 4, count: 6, text: "$13.5 million" },
  { line: 10, from: 11, count: 2, text: "2,100" },
  { line: 14, from: 3, count: 4, text: "874 million" },
  { line: 15, from: 3, count: 5, text: "0.03 percent." },
  { line: 19, from: 4, count: 2, text: "2025," },
  { line: 19, from: 10, count: 5, text: "$131 million" },
  { line: 19, from: 16, count: 2, text: "8,000" },
];
