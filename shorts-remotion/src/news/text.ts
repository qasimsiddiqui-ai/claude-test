// Text helpers for the news format: *highlight* markup and subtitle line
// breaking. Pure functions, also used by scripts/timeline.ts for checks.

export type Run = { text: string; hl: boolean };

// "the *first* foreign" -> [{the }, {first, hl}, { foreign}]
export const parseRuns = (s: string): Run[] => {
  const out: Run[] = [];
  s.split(/(\*[^*]+\*)/).forEach((part) => {
    if (!part) return;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) out.push({ text: part.slice(1, -1), hl: true });
    else out.push({ text: part, hl: false });
  });
  return out;
};

export const plain = (s: string) => s.replace(/\*/g, "");

export const SUB_MAX_CHARS = 32;

// Break a subtitle into at most two lines of at most SUB_MAX_CHARS characters,
// as balanced as possible. Breaks only at plain spaces: a non-breaking space
// keeps a name or a number with its unit together. "\n" forces the break.
// Returns lines with markup kept; `ok` is false if the rules cannot be met.
export const breakSubtitle = (text: string): { lines: string[]; ok: boolean } => {
  if (text.includes("\n")) {
    const lines = text.split("\n").map((l) => l.trim());
    return { lines, ok: lines.length <= 2 && lines.every((l) => plain(l).length <= SUB_MAX_CHARS) };
  }
  const len = (s: string) => plain(s).length;
  if (len(text) <= SUB_MAX_CHARS) return { lines: [text], ok: true };
  const tokens = text.split(/ +/).filter(Boolean);
  let best: string[] | null = null;
  let bestScore = Infinity;
  for (let i = 1; i < tokens.length; i++) {
    const a = tokens.slice(0, i).join(" ");
    const b = tokens.slice(i).join(" ");
    if (len(a) > SUB_MAX_CHARS || len(b) > SUB_MAX_CHARS) continue;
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
