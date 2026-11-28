// Pure helpers for the MCP tool layer: argument parsing, workspace choice,
// picking stills, and rendering validation issues as text. No Next, no
// Cloudflare, no database: unit-tested in refs.test.ts.

import type { Issue } from "@studio/video-spec";

export class ToolInputError extends Error {}

/**
 * Normalise a video reference. Numbers ("14", "#14", 14) become numbers;
 * anything else is treated as a video id ("vid_…").
 */
export function parseVideoRef(ref: string | number): string | number {
  if (typeof ref === "number") {
    if (!Number.isInteger(ref) || ref <= 0) throw new ToolInputError(`"${ref}" is not a video number. Use the number shown on the card, e.g. 14 or "#14".`);
    return ref;
  }
  const s = ref.trim();
  if (!s) throw new ToolInputError("Name the video: its number (e.g. 14 or \"#14\") or its id.");
  const m = /^#?\s*(\d+)$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    if (n <= 0) throw new ToolInputError(`"${ref}" is not a video number.`);
    return n;
  }
  return s;
}

export type WorkspaceChoice = { id: string; name: string; slug: string | null; role: string | null };

/**
 * Choose a workspace by id, slug or name (case-insensitive). Without a
 * reference: the user's only workspace, or their first one (oldest membership).
 */
export function pickWorkspace<W extends WorkspaceChoice>(workspaces: W[], ref?: string | null): W {
  if (workspaces.length === 0) {
    throw new ToolInputError("You are not a member of any workspace yet. Open the app once to create one, or ask the owner for an invitation.");
  }
  const want = ref?.trim();
  if (!want) return workspaces[0]!;
  const lower = want.toLowerCase();
  const hit =
    workspaces.find((w) => w.id === want) ??
    workspaces.find((w) => w.slug?.toLowerCase() === lower) ??
    workspaces.find((w) => w.name.toLowerCase() === lower);
  if (hit) return hit;
  const list = workspaces.map((w) => `${w.name} (${w.slug ?? w.id})`).join(", ");
  throw new ToolInputError(`No workspace "${want}". Yours: ${list}.`);
}

/** `n` items spread evenly across `items`, always including the first and last. */
export function pickEvenly<T>(items: readonly T[], n: number): T[] {
  if (n <= 0) return [];
  if (items.length <= n) return [...items];
  if (n === 1) return [items[Math.floor(items.length / 2)]!];
  const out: T[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    const idx = Math.round((i * (items.length - 1)) / (n - 1));
    if (!seen.has(idx)) {
      seen.add(idx);
      out.push(items[idx]!);
    }
  }
  return out;
}

/** ["scenes", 2, "lines", 0, "text"] → "scenes[2].lines[0].text" */
export function pathString(path: readonly (string | number)[] | undefined): string {
  if (!path || path.length === 0) return "";
  let s = "";
  for (const p of path) {
    if (typeof p === "number") s += `[${p}]`;
    else s += s ? `.${p}` : p;
  }
  return s;
}

/** Issues as a markdown list, errors first. */
export function issuesMarkdown(issues: readonly Issue[], opts: { max?: number } = {}): string {
  if (issues.length === 0) return "No problems.";
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
  const max = opts.max ?? 60;
  const lines = sorted.slice(0, max).map((i) => {
    const where = pathString(i.path);
    const tag = i.severity === "error" ? "ERROR" : "warning";
    const loc = where ? ` at \`${where}\`` : i.lineId ? ` (line ${i.lineId})` : i.sceneId ? ` (scene ${i.sceneId})` : "";
    // Schema messages repeat the path ("scenes.1.type: …"); the location already says it.
    const dotted = i.path?.join(".");
    const message = dotted && i.message.startsWith(`${dotted}: `) ? i.message.slice(dotted.length + 2) : i.message;
    return `- ${tag}${loc}: ${message} [${i.code}]`;
  });
  if (sorted.length > max) lines.push(`- … and ${sorted.length - max} more.`);
  return lines.join("\n");
}

export function countIssues(issues: readonly Issue[]) {
  const errors = issues.filter((i) => i.severity === "error").length;
  return { errors, warnings: issues.length - errors };
}

/**
 * A script argument may arrive as an object or as a JSON string (some clients
 * stringify nested objects). Returns the parsed value.
 */
export function parseScriptArg(script: unknown): unknown {
  if (typeof script !== "string") return script;
  const s = script.trim();
  try {
    return JSON.parse(s);
  } catch (e) {
    throw new ToolInputError(`The script is a string but not valid JSON: ${(e as Error).message}. Send the spec as a JSON object.`);
  }
}

/** Shorten text for compact listings. */
export function clip(text: string | null | undefined, max: number): string {
  if (!text) return "";
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Quote a value for a POSIX shell command line. */
export function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** "45.2" → "45s"; null → "?" */
export function seconds(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "?";
  return `${Math.round(n)}s`;
}
