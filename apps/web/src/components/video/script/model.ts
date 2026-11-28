// Pure helpers for the script editor: normalising a loose spec, indexing
// validation issues by scene and line, and building new scenes.

import { ensureIds, newId } from "@studio/video-spec";
import type { DraftLine, DraftScene, DraftSpec, Issue, SceneTypeInfo } from "../types";

export const SHARED_KEYS = new Set(["id", "type", "lines"]);

export function isObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** Make a loose value editable: an object with a scenes array, every scene and line with an id. */
export function toDraft(input: unknown): DraftSpec | null {
  if (!isObject(input) || !Array.isArray(input.scenes)) return null;
  const withIds = ensureIds(input) as Record<string, unknown>;
  const scenes = (withIds.scenes as unknown[]).map((s): DraftScene => {
    const scene = isObject(s) ? s : {};
    const lines = Array.isArray(scene.lines) ? scene.lines : [];
    return {
      ...scene,
      id: String(scene.id ?? newId("sc")),
      type: typeof scene.type === "string" ? scene.type : "",
      lines: lines.map(
        (l): DraftLine => (isObject(l) ? { ...l, id: String(l.id ?? newId("ln")), text: typeof l.text === "string" ? l.text : "" } : { id: newId("ln"), text: String(l ?? "") }),
      ),
    };
  });
  return { ...withIds, scenes } as DraftSpec;
}

/** Fields of a scene other than id, type and lines (edited as JSON). */
export function sceneFields(scene: DraftScene): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(scene)) if (!SHARED_KEYS.has(k)) out[k] = v;
  return out;
}

export function withFields(scene: DraftScene, fields: Record<string, unknown>): DraftScene {
  const out: Record<string, unknown> = { id: scene.id, type: scene.type };
  for (const [k, v] of Object.entries(fields)) if (!SHARED_KEYS.has(k)) out[k] = v;
  out.lines = scene.lines;
  return out as DraftScene;
}

/** A new scene of a type, from the format's template, with fresh ids. */
export function newScene(info: SceneTypeInfo | undefined, type: string): DraftScene {
  const t = info?.template ?? { type, lines: [{ text: "" }] };
  const tplLines = Array.isArray(t.lines) ? (t.lines as unknown[]) : [];
  const lines: DraftLine[] = (tplLines.length ? tplLines : [{ text: "" }]).map((l) => {
    const line = isObject(l) ? l : { text: String(l) };
    return { ...line, id: newId("ln"), text: typeof line.text === "string" ? line.text : "" };
  });
  return { ...structuredClone(t), id: newId("sc"), type, lines } as DraftScene;
}

/** Switch a scene's type: keep fields the new type knows, fill its required ones from the template, drop unknown cues. */
export function changeType(scene: DraftScene, info: SceneTypeInfo | undefined, type: string): DraftScene {
  const known = new Set(info?.fields.map((f) => f.name) ?? []);
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(sceneFields(scene))) if (!info || known.has(k)) fields[k] = v;
  for (const f of info?.fields ?? []) {
    if (f.required && fields[f.name] === undefined && info?.template[f.name] !== undefined) fields[f.name] = structuredClone(info.template[f.name]);
  }
  const cues = new Set(info?.cues ?? []);
  const lines = scene.lines.map((l) => {
    if (l.cue === undefined || cues.has(l.cue)) return l;
    const { cue: _drop, ...rest } = l;
    void _drop;
    return rest as DraftLine;
  });
  return withFields({ ...scene, type, lines }, fields);
}

export function move<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const out = arr.slice();
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x!);
  return out;
}

export type IssueIndex = {
  general: Issue[];
  byScene: Map<string, Issue[]>;
  byLine: Map<string, Issue[]>;
};

/** Attach each issue to its scene and line (by id, else by path index). */
export function indexIssues(issues: Issue[], draft: DraftSpec | null): IssueIndex {
  const idx: IssueIndex = { general: [], byScene: new Map(), byLine: new Map() };
  const push = (m: Map<string, Issue[]>, k: string, i: Issue) => m.set(k, [...(m.get(k) ?? []), i]);
  for (const issue of issues) {
    let sceneId = issue.sceneId;
    let lineId = issue.lineId;
    const p = issue.path ?? [];
    if (!sceneId && p[0] === "scenes" && typeof p[1] === "number") sceneId = draft?.scenes[p[1]]?.id;
    if (!lineId && sceneId && p[2] === "lines" && typeof p[3] === "number") {
      lineId = draft?.scenes.find((s) => s.id === sceneId)?.lines[p[3]]?.id;
    }
    if (lineId) push(idx.byLine, lineId, issue);
    if (sceneId) push(idx.byScene, sceneId, issue);
    else idx.general.push(issue);
  }
  return idx;
}

export function countBySeverity(issues: Issue[]) {
  let errors = 0;
  let warnings = 0;
  for (const i of issues) {
    if (i.severity === "error") errors++;
    else warnings++;
  }
  return { errors, warnings };
}

export function pathLabel(path: Issue["path"]) {
  return path && path.length ? path.join(".") : null;
}

export const pretty = (v: unknown) => JSON.stringify(v, null, 2);
