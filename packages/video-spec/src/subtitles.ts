import type { Issue, VideoSpec } from "./types";
import { breakSubtitle, hasEmoji, NBSP, spokenWords, stripMarkup, SUB_MAX_CHARS, SUB_MAX_LINES, SUB_WORDS } from "./text";

export type SubtitleCheckOptions = {
  /** Characters per subtitle line. Default SUB_MAX_CHARS (32). */
  maxChars?: number;
  /** Ideal spoken words per subtitle; outside gives a warning. Default 5-9. */
  words?: { min: number; max: number };
};

// A break between these two tokens most likely splits a name ("Zeeshan / Ali")
// or a number from its unit ("19 / November", "$1.76 / trillion").
const NUMBER = /^[$€£]?[\d.,]+[%+]?$/;
const UNIT_WORD =
  /^(thousand|million|billion|trillion|percent|per|years?|months?|weeks?|days?|hours?|minutes?|seconds?|km|kg|m|cm|mph|kph|dollars?|euros?|pounds?|yen|people|points?|times|degrees|[A-Z][a-z]{2,8}\b)([,.;:!?]|$)/;
const CAPITALISED = /^[A-Z][\p{L}'’-]*$/u;
const looksSplit = (endOfFirst: string, startOfSecond: string, firstLineWords: number) => {
  const a = stripMarkup(endOfFirst);
  const b = stripMarkup(startOfSecond);
  if (/[.,;:!?”"]$/.test(a)) return false; // a phrase ends here: a fine place to break
  if (NUMBER.test(a) && UNIT_WORD.test(b)) return true;
  if (/^[A-Z]/.test(b) && NUMBER.test(b)) return false;
  // Two capitalised words across the break, and the first is not the first word of the subtitle.
  return firstLineWords > 1 && CAPITALISED.test(a) && CAPITALISED.test(b.replace(/[,.;:!?’'s]+$/, ""));
};

/**
 * Subtitle rules (shorts-briefs/PRODUCTION.md), checked against the same line
 * breaking the renderers draw with:
 *
 * - error   `subtitle.too_long`         does not fit 2 lines of ~32 characters
 * - error   `subtitle.emoji`            emoji (no emoji font on the render machines)
 * - error   `subtitle.highlights`       more than one *highlighted* word
 * - error   `subtitle.markup`           unbalanced * markup
 * - warning `subtitle.split_name`       the automatic break splits a name or a number from its unit: join them with a non-breaking space
 * - warning `subtitle.word_count`       outside 5-9 spoken words
 * - error   `subtitle.empty`            nothing to show
 *
 * A line with a `display` override is checked as displayed.
 */
export const checkSubtitles = (spec: VideoSpec, opts: SubtitleCheckOptions = {}): Issue[] => {
  const maxChars = opts.maxChars ?? SUB_MAX_CHARS;
  const words = opts.words ?? SUB_WORDS;
  const issues: Issue[] = [];
  spec.scenes.forEach((scene, si) => {
    scene.lines.forEach((line, li) => {
      // What is shown: the display override when the line has one.
      const shown = typeof line.display === "string" ? "display" : "text";
      const text = (shown === "display" ? line.display : line.text) ?? "";
      const at = { path: ["scenes", si, "lines", li, shown], sceneId: scene.id, lineId: line.id };
      const quoted = `"${text.replace(/\n/g, "\\n").replace(/\u00a0/g, "·")}"`;
      const push = (severity: Issue["severity"], code: string, message: string) => issues.push({ severity, code, message, ...at });

      if (!stripMarkup(text).trim()) {
        push("error", "subtitle.empty", "The line has no text.");
        return;
      }
      if (hasEmoji(text)) push("error", "subtitle.emoji", `Remove the emoji: there is no emoji font on the render machine. ${quoted}`);

      const stars = (text.match(/\*/g) ?? []).length;
      if (stars % 2 === 1) push("error", "subtitle.markup", `Unbalanced *: wrap exactly one word in *asterisks* to highlight it. ${quoted}`);
      else if (stars > 2) push("error", "subtitle.highlights", `At most one *highlighted* word per subtitle; this line has ${stars / 2}. ${quoted}`);

      const { lines, ok } = breakSubtitle(text, maxChars);
      if (!ok) {
        const forced = text.includes("\n");
        push(
          "error",
          "subtitle.too_long",
          forced
            ? `With the forced break ("\\n") this needs ${lines.length} lines or a line over ${maxChars} characters (max ${SUB_MAX_LINES} lines of ${maxChars}). ${quoted}`
            : `Does not fit ${SUB_MAX_LINES} lines of ${maxChars} characters (${stripMarkup(text).length} characters; non-breaking spaces cannot be broken). Shorten it or split it into two lines of the script. ${quoted}`,
        );
      } else if (lines.length === 2 && !text.includes("\n")) {
        const a = lines[0]!.split(" ");
        const b = lines[1]!.split(" ");
        const last = a[a.length - 1]!;
        const first = b[0]!;
        if (!last.includes(NBSP) && !first.includes(NBSP) && looksSplit(last, first, a.length))
          push(
            "warning",
            "subtitle.split_name",
            `The subtitle breaks between "${stripMarkup(last)}" and "${stripMarkup(first)}". If that is one name or a number with its unit, join them with a non-breaking space (U+00A0). Shown as: [${lines.map(stripMarkup).join("] / [")}]`,
          );
      }

      const n = spokenWords(text);
      if (n < words.min || n > words.max)
        push("warning", "subtitle.word_count", `${n} spoken words; ${words.min}-${words.max} reads best as one subtitle. ${quoted}`);
    });
  });
  return issues;
};
