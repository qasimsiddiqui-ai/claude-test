// Pure helpers for the studio session: comparing specs like JSON, listing what
// changed between two versions, and deciding whether a push would overwrite
// someone else's edit in the app.

export type Change =
  | { path: string; kind: "changed"; before: unknown; after: unknown }
  | { path: string; kind: "added"; after: unknown }
  | { path: string; kind: "removed"; before: unknown }
  | { path: string; kind: "reordered" };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Keys whose value is not undefined: JSON drops the others. */
const keysOf = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined);

/** Deep equality with JSON semantics: key order and undefined fields do not matter. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => sameJson(v, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const ka = keysOf(a);
    if (ka.length !== keysOf(b).length) return false;
    return ka.every((k) => b[k] !== undefined && sameJson(a[k], b[k]));
  }
  return false;
}

const join = (base: string, key: string | number) => (typeof key === "number" ? `${base}[${key}]` : base ? `${base}.${key}` : key);

/** Array items carry unique string ids (scenes, lines): match them by id. */
function ids(arr: unknown[]): string[] | null {
  const out: string[] = [];
  for (const v of arr) {
    if (!isObject(v) || typeof v.id !== "string" || !v.id) return null;
    out.push(v.id);
  }
  return new Set(out).size === out.length ? out : null;
}

function diffArrays(path: string, a: unknown[], b: unknown[], out: Change[]) {
  const ia = ids(a);
  const ib = ids(b);
  if (!ia || !ib) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (i >= a.length) out.push({ path: join(path, i), kind: "added", after: b[i] });
      else if (i >= b.length) out.push({ path: join(path, i), kind: "removed", before: a[i] });
      else diffInto(join(path, i), a[i], b[i], out);
    }
    return;
  }
  ia.forEach((id, i) => {
    if (!ib.includes(id)) out.push({ path: join(path, i), kind: "removed", before: a[i] });
  });
  ib.forEach((id, i) => {
    const j = ia.indexOf(id);
    if (j < 0) out.push({ path: join(path, i), kind: "added", after: b[i] });
    else diffInto(join(path, i), a[j], b[i], out);
  });
  const kept = ia.filter((id) => ib.includes(id));
  if (kept.join("\n") !== ib.filter((id) => ia.includes(id)).join("\n")) out.push({ path, kind: "reordered" });
}

function diffInto(path: string, a: unknown, b: unknown, out: Change[]) {
  if (sameJson(a, b)) return;
  if (Array.isArray(a) && Array.isArray(b)) return diffArrays(path, a, b, out);
  if (isObject(a) && isObject(b)) {
    const keys = [...new Set([...keysOf(a), ...keysOf(b)])].sort();
    for (const k of keys) {
      if (a[k] === undefined) out.push({ path: join(path, k), kind: "added", after: b[k] });
      else if (b[k] === undefined) out.push({ path: join(path, k), kind: "removed", before: a[k] });
      else diffInto(join(path, k), a[k], b[k], out);
    }
    return;
  }
  out.push({ path, kind: "changed", before: a, after: b });
}

/**
 * What changed from `before` to `after`, as leaf paths like
 * `scenes[2].lines[0].text`. Arrays of items with ids (scenes, lines) are
 * matched by id, so inserting a line is one change, not a shift of every later one.
 */
export function diffSpecs(before: unknown, after: unknown): Change[] {
  const out: Change[] = [];
  diffInto("", before, after, out);
  return out;
}

function short(v: unknown): string {
  if (typeof v === "string") return JSON.stringify(v.length > 40 ? `${v.slice(0, 39)}…` : v);
  const s = JSON.stringify(v) ?? "undefined";
  return s.length > 40 ? `${s.slice(0, 39)}…` : s;
}

/** One change as a terminal line: `scenes[1].title: "One" → "Uno"`. */
export function describeChange(c: Change): string {
  const where = c.path || "(spec)";
  if (c.kind === "changed" && !isObject(c.before) && !Array.isArray(c.before)) return `${where}: ${short(c.before)} → ${short(c.after)}`;
  return `${where}: ${c.kind}`;
}

export type ConflictCheck = { status: "clean" } | { status: "same" } | { status: "conflict"; appChanges: Change[]; overlap: string[] };

const touches = (p: string, q: string) => p === q || p.startsWith(`${q}.`) || p.startsWith(`${q}[`) || q.startsWith(`${p}.`) || q.startsWith(`${p}[`);

/**
 * Before pushing `local`, compare the app's current spec with `base`, the one
 * the session started from (or last pushed). `clean`: nobody else changed it.
 * `same`: the app already has exactly the local version. `conflict`: someone
 * changed it meanwhile; `overlap` lists the app's changes to fields the local
 * edit changed too.
 */
export function checkConflict({ base, app, local }: { base: unknown; app: unknown; local: unknown }): ConflictCheck {
  if (sameJson(app, base)) return { status: "clean" };
  if (sameJson(app, local)) return { status: "same" };
  const appChanges = diffSpecs(base, app);
  const localPaths = diffSpecs(base, local).map((c) => c.path);
  const overlap = appChanges.map((c) => c.path).filter((p) => localPaths.some((q) => touches(p, q)));
  return { status: "conflict", appChanges, overlap };
}
