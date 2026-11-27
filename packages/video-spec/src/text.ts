// Script-line markup and subtitle line breaking. Pure functions shared by the
// checks (here and in @studio/formats) and by every renderer, so what is
// checked is exactly what is drawn.
//
// Markup in a line's text:
//   *word*   colours ONE word or number (the key word of the subtitle)
//   U+00A0   non-breaking space: keeps a name or a number with its unit together
//   "\n"     forces the subtitle line break

export const NBSP = "\u00a0";

/** Maximum characters per subtitle line (plain text, after removing markup). */
export const SUB_MAX_CHARS = 32;
/** Maximum subtitle lines on screen. */
export const SUB_MAX_LINES = 2;
/** Ideal number of spoken words per subtitle. */
export const SUB_WORDS = { min: 5, max: 9 } as const;

export type Run = { text: string; hl: boolean };

/** "the *first* foreign" -> [{the }, {first, hl}, { foreign}] */
export const parseRuns = (s: string): Run[] => {
  const out: Run[] = [];
  s.split(/(\*[^*]+\*)/).forEach((part) => {
    if (!part) return;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) out.push({ text: part.slice(1, -1), hl: true });
    else out.push({ text: part, hl: false });
  });
  return out;
};

/** Removes highlight markup only (keeps NBSP and "\n"). Used to measure line length. */
export const stripMarkup = (s: string) => s.replace(/\*/g, "");

/** Plain text for speech and search: no markup, NBSP as a space, breaks as spaces, single spaces. */
export const plainText = (s: string) =>
  stripMarkup(s)
    .replace(/\u00a0/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();

/** Words as they would be spoken: a 4-digit year like 2018 counts as two words. */
export const spokenWords = (text: string) =>
  stripMarkup(text)
    .split(/[\s\u00a0]+/)
    .filter(Boolean)
    .reduce((n, w) => n + (/^\d{4}\W*$/.test(w) ? 2 : 1), 0);

/**
 * Break a subtitle into at most two lines of at most SUB_MAX_CHARS characters,
 * as balanced as possible. Breaks only at plain spaces: a non-breaking space
 * keeps a name or a number with its unit together. "\n" forces the break.
 * Returns lines with markup kept; `ok` is false if the rules cannot be met.
 */
export const breakSubtitle = (text: string, maxChars = SUB_MAX_CHARS): { lines: string[]; ok: boolean } => {
  if (text.includes("\n")) {
    const lines = text.split("\n").map((l) => l.trim());
    return { lines, ok: lines.length <= SUB_MAX_LINES && lines.every((l) => stripMarkup(l).length <= maxChars) };
  }
  const len = (s: string) => stripMarkup(s).length;
  if (len(text) <= maxChars) return { lines: [text], ok: true };
  const tokens = text.split(/ +/).filter(Boolean);
  let best: string[] | null = null;
  let bestScore = Infinity;
  for (let i = 1; i < tokens.length; i++) {
    const a = tokens.slice(0, i).join(" ");
    const b = tokens.slice(i).join(" ");
    if (len(a) > maxChars || len(b) > maxChars) continue;
    // Balanced lines, slightly preferring a longer top line, and a break after
    // punctuation (a natural phrase end).
    let score = Math.abs(len(a) - len(b)) + (len(b) > len(a) ? 2 : 0);
    if (/[.!?]$/.test(a)) score -= 14;
    else if (/[,;:]$/.test(a)) score -= 6;
    if (score < bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best ? { lines: best, ok: true } : { lines: [text], ok: false };
};

// Emoji and pictographs (no emoji font on the render machines). ©, ® and ™ are
// pictographic in Unicode but render fine in text fonts, so they are allowed.
const EMOJI_RE = /(?![©®™])[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;
export const hasEmoji = (s: string) => EMOJI_RE.test(s);
