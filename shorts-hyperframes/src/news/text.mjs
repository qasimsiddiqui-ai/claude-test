// Text helpers for the news format: markup, width estimates, line breaking.
export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const r3 = (n) => Math.round(n * 1000) / 1000;

// "*word*" marks the key word or phrase (coloured). plain() removes the marks.
export const plain = (s) => String(s).replace(/\*/g, "");
export const hl = (s, cls = "hl") => esc(s).replace(/\*([^*]+)\*/g, `<span class="${cls}">$1</span>`);
export const wordsOf = (s) => plain(s).trim().split(/\s+/).filter(Boolean);

// Width of a string in em for Inter at a given weight. An estimate, kept on the safe side.
const NARROW = new Set([..."iIjlJ1!.,:;'’|()[] "]);
const WIDE = new Set([..."MWmw@%"]);
export function emWidth(text, { caps = false, weight = 900 } = {}) {
  const t = caps ? String(text).toUpperCase() : String(text);
  let w = 0;
  for (const ch of t) {
    if (ch === " ") w += 0.26;
    else if (NARROW.has(ch)) w += 0.3;
    else if (WIDE.has(ch)) w += 0.95;
    else if (/[0-9]/.test(ch)) w += 0.64;
    else if (/[A-Z]/.test(ch)) w += 0.72;
    else if (/[a-z]/.test(ch)) w += 0.58;
    else w += 0.6;
  }
  const k = weight >= 900 ? 1.04 : weight >= 700 ? 0.98 : 1.0;
  return w * k;
}

// Largest size at which one line fits maxWidth.
export function fitLine(text, maxWidth, maxSize, minSize = 28, opts = {}) {
  const em = emWidth(plain(text), opts);
  return Math.max(minSize, Math.min(maxSize, Math.floor(maxWidth / Math.max(em, 0.1))));
}

// Greedy wrap by estimated width. Returns an array of lines (markup kept).
export function wrap(text, size, maxWidth, opts = {}) {
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let cur = [];
  for (const w of words) {
    const test = [...cur, w].join(" ");
    if (cur.length && emWidth(plain(test), opts) * size > maxWidth) {
      lines.push(cur.join(" "));
      cur = [w];
    } else cur.push(w);
  }
  if (cur.length) lines.push(cur.join(" "));
  return repairMarks(lines);
}
// A "*...*" span split across lines is closed and reopened so each line's markup is whole.
function repairMarks(lines) {
  let open = false;
  return lines.map((l) => {
    let s = (open ? "*" : "") + l;
    const n = (l.match(/\*/g) ?? []).length;
    if (n % 2 === 1) open = !open;
    if (open) s += "*";
    return s;
  });
}

// Largest size (step 2) at which the text wraps into at most maxLines lines.
export function fitBlock(text, maxWidth, maxLines, maxSize, minSize = 28, opts = {}) {
  for (let size = maxSize; size >= minSize; size -= 2) {
    const lines = wrap(text, size, maxWidth, opts);
    if (lines.length <= maxLines) return { size, lines };
  }
  return { size: minSize, lines: wrap(text, minSize, maxWidth, opts) };
}

// Subtitle line breaks: at most 2 lines of about maxChars, never inside a "keep together"
// phrase, a highlighted phrase or a number with its unit; prefers breaks after commas and
// avoids leaving a short function word at a line end.
const WEAK = new Set(["a", "an", "the", "of", "to", "on", "in", "and", "or", "for", "at", "by", "with", "from", "his", "her", "its", "is"]);
export function breakSubtitle(text, maxChars, keep = []) {
  const words = String(text).trim().split(/\s+/);
  const p = words.map(plain);
  const full = p.join(" ");
  if (full.length <= maxChars || words.length < 2) return [text];
  const lower = p.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}'’-]+$/u, ""));
  const locked = new Set(); // break before index i is not allowed
  for (const phrase of keep) {
    const pw = phrase.toLowerCase().split(/\s+/);
    for (let i = 0; i + pw.length <= words.length; i++)
      if (pw.every((x, j) => lower[i + j] === x.toLowerCase())) for (let j = 1; j < pw.length; j++) locked.add(i + j);
  }
  let stars = 0;
  for (let i = 0; i < words.length; i++) {
    if (i > 0 && stars % 2 === 1) locked.add(i); // inside a highlighted phrase
    stars += (words[i].match(/\*/g) ?? []).length;
    if (i > 0 && /\d/.test(p[i - 1]) && !/[,.;:!?%]$/.test(p[i - 1])) locked.add(i); // "240 | million", "25 | November" ("80% | of" may break)
  }
  let best = null;
  for (let i = 1; i < words.length; i++) {
    if (locked.has(i)) continue;
    const a = p.slice(0, i).join(" "),
      b = p.slice(i).join(" ");
    let score = Math.max(a.length, b.length);
    if (a.length > maxChars || b.length > maxChars) score += 100;
    if (/,$/.test(p[i - 1])) score -= 5;
    if (WEAK.has(lower[i - 1])) score += 8;
    if (WEAK.has(lower[i])) score -= 1; // a new line may open with "of", "to", "the"...
    if (words[i].startsWith("*")) score -= 2; // a break just before the key phrase reads naturally
    if (!best || score < best.score) best = { score, i };
  }
  if (!best) return [text];
  return [words.slice(0, best.i).join(" "), words.slice(best.i).join(" ")];
}
