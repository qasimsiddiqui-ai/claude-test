// Transcript check: how close is what the speech-to-text heard to the line?
// Score = 1 - word error rate after normalisation, clamped to 0..1.

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** English words for 0..999,999,999 (no "and"), e.g. 1984 -> "one thousand nine hundred eighty four". */
export function numberToWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 1e9) return String(n);
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred` + (n % 100 ? ` ${numberToWords(n % 100)}` : "");
  if (n < 1e6) return `${numberToWords(Math.floor(n / 1000))} thousand` + (n % 1000 ? ` ${numberToWords(n % 1000)}` : "");
  return `${numberToWords(Math.floor(n / 1e6))} million` + (n % 1e6 ? ` ${numberToWords(n % 1e6)}` : "");
}

/** A 4-digit year as it is usually said: 2021 "twenty twenty one", 1905 "nineteen oh five", 2007 "two thousand seven", 1900 "nineteen hundred". */
export function yearToWords(n: number): string {
  if (n >= 2000 && n <= 2009) return numberToWords(n);
  const hi = Math.floor(n / 100);
  const lo = n % 100;
  if (lo === 0) return `${numberToWords(hi)} hundred`;
  return `${numberToWords(hi)} ${lo < 10 ? `oh ${ONES[lo]}` : numberToWords(lo)}`;
}

/**
 * Lowercase words with punctuation, accents and markup removed; numbers spelled
 * out, "$300 billion" as "three hundred billion dollars". With `years`, 4-digit
 * numbers from 1100 to 2099 are read as years ("twenty twenty one").
 */
export function normaliseWords(text: string, opts: { years?: boolean } = {}): string[] {
  let t = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/ /g, " ")
    .replace(/&/g, " and ")
    .replace(/([$£€])\s?(\d[\d,.]*)(\s+(?:thousand|million|billion|trillion)\b)?/gi, (_m, c: string, n: string, scale = "") => ` ${n}${scale} ${c === "$" ? "dollars" : c === "£" ? "pounds" : "euros"} `)
    .replace(/%/g, " percent ")
    .replace(/\+/g, " plus ")
    .replace(/(\d),(?=\d{3}\b)/g, "$1") // 1,000 -> 1000
    .replace(/(\d)\.(\d)/g, "$1 point $2")
    .replace(/'/g, "") // don't -> dont
    .replace(/[^a-z0-9\s]+/g, " ");
  t = t.replace(/\d+/g, (d) => {
    const n = Number(d);
    if (opts.years && d.length === 4 && n >= 1100 && n <= 2099) return ` ${yearToWords(n)} `;
    return ` ${d.length > 9 ? d.split("").map((c) => ONES[Number(c)]).join(" ") : numberToWords(n)} `;
  });
  const words = t.split(/\s+/).filter(Boolean).map((w) => SPELLING[w] ?? w);
  // "four hundred and thirty five" is said for 435 as often as "four hundred thirty five": drop that "and".
  return words.filter((w, i) => !(w === "and" && (words[i - 1] === "hundred" || words[i - 1] === "thousand" || words[i - 1] === "million") && NUMBER_WORDS.has(words[i + 1] ?? "")));
}

/** Spellings speech-to-text writes the American way: "tonnes" is heard as "tons". */
const SPELLING: Record<string, string> = { tonnes: "tons", tonne: "ton", metres: "meters", metre: "meter", litres: "liters", litre: "liter", kilometres: "kilometers", kilometre: "kilometer" };
const NUMBER_WORDS = new Set([...ONES, ...TENS.filter(Boolean)]);

/** Word-level Levenshtein distance. */
export function editDistance(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * 1 - WER of `heard` against `expected`, in 0..1. Two empty texts score 1.
 * Numbers are compared both ways years can be read ("2021" heard for
 * "twenty twenty-one" said is a match), and the better reading counts.
 */
export function transcriptScore(expected: string, heard: string): number {
  const score = (years: boolean) => {
    const ref = normaliseWords(expected, { years });
    const hyp = normaliseWords(heard, { years });
    if (ref.length === 0) return hyp.length === 0 ? 1 : 0;
    return Math.max(0, 1 - editDistance(ref, hyp) / ref.length);
  };
  return Math.round(Math.max(score(false), score(true)) * 1000) / 1000;
}
