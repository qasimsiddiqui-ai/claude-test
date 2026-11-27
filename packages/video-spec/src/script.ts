import type { VideoSpec } from "./types";
import { plainText } from "./text";

export type ScriptLine = { sceneId: string; lineId: string; text: string; plain: string };

/** Every line of the script in order: raw text (with markup) and plain text (for voice). */
export const scriptLines = (spec: VideoSpec): ScriptLine[] =>
  spec.scenes.flatMap((s) => s.lines.map((l) => ({ sceneId: s.id, lineId: l.id, text: l.text, plain: plainText(l.text) })));

/** The whole script as plain text, one line per script line. */
export const scriptText = (spec: VideoSpec) => scriptLines(spec).map((l) => l.plain).join("\n");
