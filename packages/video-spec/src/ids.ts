import type { VideoSpec } from "./types";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Short random id, e.g. newId("ln") -> "ln_k3v9x2ma7q". 10 base-36 characters (~51 bits). */
export const newId = (prefix?: string, length = 10): string => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += ALPHABET[b % 36];
  return prefix ? `${prefix}_${s}` : s;
};

type Loose = Record<string, unknown>;

/**
 * Returns a copy of the spec in which every scene and line has an id. Existing
 * ids are kept; missing or empty ones (and duplicates, after the first) get new
 * ones. Lines given as plain strings become `{ id, text }`. Accepts loose input
 * (e.g. a script Claude wrote without ids) and does not validate anything else.
 */
export function ensureIds<T extends VideoSpec>(spec: T): T;
export function ensureIds(spec: unknown): unknown;
export function ensureIds(spec: unknown): unknown {
  if (!spec || typeof spec !== "object" || !Array.isArray((spec as Loose).scenes)) return spec;
  const seen = new Set<string>();
  const fresh = (prefix: string, id: unknown) => {
    if (typeof id === "string" && id.length > 0 && !seen.has(id)) {
      seen.add(id);
      return id;
    }
    let n = newId(prefix);
    while (seen.has(n)) n = newId(prefix);
    seen.add(n);
    return n;
  };
  const scenes = ((spec as Loose).scenes as unknown[]).map((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const scene = { ...(raw as Loose) };
    scene.id = fresh("sc", scene.id);
    if (Array.isArray(scene.lines))
      scene.lines = scene.lines.map((l: unknown) => {
        if (typeof l === "string") return { id: fresh("ln", undefined), text: l };
        if (!l || typeof l !== "object") return l;
        const line = { ...(l as Loose) };
        line.id = fresh("ln", line.id);
        return line;
      });
    return scene;
  });
  return { ...(spec as Loose), scenes };
}
