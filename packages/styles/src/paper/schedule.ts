// Every moment of a Paper video, from the spec and the timeline: when each
// scene starts and ends, the paper it sits on and its arrangement, the camera
// track, when each element of its block lands (word anchors resolved, the rest
// spread over the scene's spoken words), the swooshes, and the sound cues.
// The renderer draws what it says; the sound generator places its effects on
// its cues. Pure: the same spec and timeline give the same schedule.

import { resolveAnchor, type Anchor, type SceneTiming, type Timeline } from "@studio/video-spec";
import type { DataTable } from "@studio/assets";
import { DEFAULT_CAMERA, type CameraTrack, type Focus } from "./camera";
import { resolveRows } from "./data";
import type { PaperMode } from "./palette";
import type { PaperScene, PaperSpec } from "./schema";

export const SFX_KINDS = ["whoosh", "tick", "thump", "shimmer"] as const;
export type SfxKind = (typeof SFX_KINDS)[number];
export type Sfx = { kind: SfxKind; frame: number; gain: number };

export type SceneSchedule = {
  id: string;
  type: PaperScene["type"];
  index: number;
  start: number;
  end: number;
  mode: PaperMode;
  /** Index of the paper's arrangement (bands, circle, wedge); it morphs from the previous scene's. */
  layout: number;
  camera: CameraTrack;
  swoosh: number | null;
  /** Frame each element lands on, by key ("card", "highlight", "row:2", "country:0"...). */
  beats: Record<string, number>;
  /** Rows of a chart: frame of each row (in data order), when the scene draws rows. */
  rows: number[];
};

export type PaperSchedule = {
  fps: number;
  total: number;
  scenes: SceneSchedule[];
  sfx: Sfx[];
  /** Act changes (title and chapter cards): the music swells. */
  swells: number[];
  /** Frame the closing fade to black starts. */
  fadeOut: number;
  /** Beats whose anchor resolved outside their scene (clamped): for the checks. */
  outside: { sceneId: string; key: string; frame: number }[];
};

export type ScheduleOptions = {
  /** Data tables of the video's data assets (by asset id), so table charts know their rows. */
  tables?: Record<string, DataTable>;
};

/** Seconds an element takes to come in: the gap the checks and spreads keep between beats. */
export const ENTER_SECONDS = 0.45;

const sec = (fps: number, s: number) => Math.round(s * fps);

/** The scene's spoken words that fall inside it (a scene cut mid-line keeps only the words after the cut). */
function sceneWords(t: SceneTiming, prev: SceneTiming | undefined, start: number, end: number) {
  const words = [...(prev?.lines ?? []), ...t.lines].flatMap((l) => l.words);
  return words.filter((w) => w.startFrame >= start && w.startFrame < end);
}

/**
 * Frames for `count` elements spread over the scene's spoken words: the first
 * on `from`, the rest on the starts of words evenly through the narration up
 * to `until`, at least `gap` frames apart.
 */
export function spread(words: { startFrame: number }[], count: number, from: number, until: number, gap: number): number[] {
  if (count <= 0) return [];
  const inside = words.map((w) => w.startFrame).filter((f) => f > from && f < until);
  const out: number[] = [from];
  for (let k = 1; k < count; k++) {
    const target = inside.length ? inside[Math.min(inside.length - 1, Math.floor((k * inside.length) / count))]! : from + Math.round(((until - from) * k) / count);
    out.push(Math.max(out[k - 1]! + gap, target));
  }
  return out.map((f) => Math.min(f, Math.max(from, until - 1)));
}

const PAPER_LAYOUT_COUNT = 4;

/**
 * Frames for elements in order, each anchored or not: unanchored elements fall
 * evenly between their anchored neighbours (or the span's ends), so the order
 * is kept whichever elements carry anchors.
 */
export function between(anchored: (number | null)[], from: number, until: number, def: number[]): number[] {
  if (anchored.every((a) => a === null)) return def.slice(0, anchored.length);
  const out = anchored.slice();
  const n = out.length;
  for (let i = 0; i < n; i++) {
    if (out[i] !== null) continue;
    let j = i;
    while (j < n && out[j] === null) j++;
    const lo = i > 0 ? out[i - 1]! : null;
    const hi = j < n ? out[j]! : null;
    for (let k = i; k < j; k++) {
      if (lo === null) out[k] = Math.round(from + ((hi! - from) * (k - i)) / (j - i));
      else if (hi === null) out[k] = Math.round(lo + ((Math.max(lo, until) - lo) * (k - i + 1)) / (j - i + 1));
      else out[k] = Math.round(lo + ((hi - lo) * (k - i + 1)) / (j - i + 1));
    }
    i = j - 1;
  }
  return out as number[];
}

/** Default paper per block: quotes and line art on light paper, the rest dark. */
export const defaultMode = (s: PaperScene): PaperMode => s.paper ?? (s.type === "quote" ? "light" : "dark");

export function buildSchedule(spec: PaperSpec, timeline: Timeline, opts: ScheduleOptions = {}): PaperSchedule {
  const fps = timeline.fps;
  const scenes: SceneSchedule[] = [];
  const sfx: Sfx[] = [];
  const swells: number[] = [];
  const outside: PaperSchedule["outside"] = [];
  const gap = sec(fps, 0.5);

  spec.scenes.forEach((scene, index) => {
    const t = timeline.scenes[index]!;
    const start = t.startFrame;
    const end = Math.max(start + 1, t.endFrame);
    const words = sceneWords(t, timeline.scenes[index - 1], start, end);
    const lastWord = words.length ? words[words.length - 1]!.endFrame : end;
    const beats: Record<string, number> = {};
    let rows: number[] = [];
    const clamp = (f: number) => Math.max(start, Math.min(end - 1, f));
    const anchor = (key: string, a: Anchor | undefined, fallback: number): number => {
      if (!a) return clamp(fallback);
      const r = resolveAnchor(timeline, a);
      if (!r) return clamp(fallback);
      if (r.frame < start - 1 || r.frame >= end) outside.push({ sceneId: scene.id, key, frame: r.frame });
      return clamp(r.frame);
    };
    /** Elements spread over the scene, each overridable by its own anchor. */
    const many = (prefix: string, items: { at?: Anchor }[], from = start, until = Math.min(end, lastWord)) => {
      const def = spread(words, items.length, from, until, gap);
      const anchored = items.map((it, i) => (it.at ? anchor(`${prefix}:${i}`, it.at, def[i]!) : null));
      return between(anchored, from, until, def).map((f, i) => (beats[`${prefix}:${i}`] = clamp(f)));
    };
    const later = (s: number) => start + sec(fps, s);
    /** Latest start for an animation of `seconds` so it has landed, its final value shown, 0.4 s before the cut. */
    const finishBy = (f: number, seconds: number) => Math.max(start, Math.min(f, end - sec(fps, seconds + 0.4)));

    switch (scene.type) {
      case "title": {
        beats.title = start;
        beats.sub = anchor("sub", scene.subAt, later(scene.kind === "term" ? 0.7 : 0.55));
        break;
      }
      case "headline": {
        const stack = scene.stack ?? [];
        const stackBeats = many("stack", stack, start, Math.min(end, start + Math.round((lastWord - start) * 0.45)));
        beats.card = stack.length ? Math.max(stackBeats[stackBeats.length - 1]! + gap, anchor("card", undefined, start + Math.round((lastWord - start) * 0.35))) : start;
        beats.card = clamp(beats.card);
        beats.highlight = anchor("highlight", scene.highlightAt, beats.card + sec(fps, 0.7));
        if (scene.body) beats.body = clamp(Math.max(beats.card + sec(fps, 0.4), beats.highlight + sec(fps, 0.5)));
        if (scene.bodyHighlight) beats.bodyHighlight = anchor("bodyHighlight", scene.bodyHighlightAt, (beats.body ?? beats.card) + sec(fps, 0.8));
        if (scene.highlight) sfx.push({ kind: "tick", frame: beats.highlight, gain: 0.8 });
        if (beats.bodyHighlight !== undefined) sfx.push({ kind: "tick", frame: beats.bodyHighlight, gain: 0.8 });
        for (const f of stackBeats) sfx.push({ kind: "thump", frame: f, gain: 0.35 });
        break;
      }
      case "quote": {
        beats.card = start;
        beats.highlight = anchor("highlight", scene.highlightAt, start + sec(fps, 0.9));
        if (scene.highlight) sfx.push({ kind: "tick", frame: beats.highlight, gain: 0.8 });
        break;
      }
      case "stat": {
        beats.label = start;
        // The count finishes at least half a second before the cut, so the figure is read whole.
        const dur = Math.min(sec(fps, scene.countSeconds ?? 1.1), Math.max(sec(fps, 0.4), end - start - sec(fps, 0.6)));
        beats.count = Math.min(anchor("count", scene.countAt, start + sec(fps, 0.15)), Math.max(start, end - sec(fps, 0.5) - dur));
        beats.countEnd = clamp(beats.count + dur);
        beats.sub = clamp(beats.countEnd - sec(fps, 0.3));
        if (scene.ring) {
          beats.ring = finishBy(anchor("ring", scene.ring.at, Math.max(beats.countEnd + gap, spread(words, 2, start, lastWord, gap)[1]!)), 1.2);
          sfx.push({ kind: "shimmer", frame: beats.ring + sec(fps, 0.9), gain: 0.6 });
        }
        sfx.push({ kind: "thump", frame: beats.countEnd, gain: 0.7 });
        break;
      }
      case "line": {
        beats.axis = start;
        const draw = anchor("draw", scene.drawAt, start + sec(fps, 0.25));
        let drawEnd = anchor("drawEnd", scene.drawUntil, draw + Math.max(sec(fps, 1.2), Math.round((end - draw) * 0.6)));
        if (drawEnd <= draw) drawEnd = clamp(draw + sec(fps, 1.2));
        drawEnd = Math.max(draw + 1, finishBy(drawEnd, 0));
        beats.draw = draw;
        beats.drawEnd = drawEnd;
        const marks = scene.marks ?? [];
        const markDefaults = spread(words, marks.length + 1, draw, lastWord, gap).slice(1);
        marks.forEach((m, i) => {
          beats[`mark:${i}`] = anchor(`mark:${i}`, m.at, Math.max(markDefaults[i] ?? drawEnd, drawEnd - sec(fps, 0.2)));
          sfx.push({ kind: "tick", frame: beats[`mark:${i}`]!, gain: 0.7 });
        });
        if (scene.change) {
          beats.change = anchor("change", scene.change.at, Math.max(drawEnd + gap, ...marks.map((_, i) => beats[`mark:${i}`]! + gap)));
          sfx.push({ kind: "thump", frame: beats.change, gain: 0.5 });
        }
        break;
      }
      case "bars":
      case "share": {
        beats.axis = start;
        const r = resolveRows(scene.data, scene.data.table ? (opts.tables?.[scene.data.table.replace(/^asset:/, "")] ?? null) : null);
        const n = r.rows.length;
        const from = start + sec(fps, 0.2);
        const until = Math.min(end, Math.max(from + sec(fps, 0.6 * Math.max(1, n)), Math.round(start + (lastWord - start) * 0.8)));
        const def = spread(words, n, from, until, sec(fps, scene.type === "share" ? 0.6 : 0.3));
        // Each bar or segment grows for 0.75 s: the last one has grown, its value shown, before the cut.
        rows = between(r.rows.map((row, i) => (row.at ? anchor(`row:${i}`, row.at, def[i]!) : null)), from, until, def).map((f) => finishBy(clamp(f), 0.75));
        rows.forEach((f) => sfx.push({ kind: "tick", frame: f, gain: 0.55 }));
        if (scene.type === "bars" && scene.reference) beats.reference = anchor("reference", scene.reference.at, (rows[rows.length - 1] ?? from) + gap);
        if (n === 0) beats.rows = from;
        break;
      }
      case "timeline": {
        beats.title = start;
        // The dot takes 0.6 s from one event to the next; the last one has landed before the cut.
        many("event", scene.events, start + sec(fps, 0.3)).forEach((f, i) => {
          beats[`event:${i}`] = finishBy(f, 0.6);
          sfx.push({ kind: "tick", frame: beats[`event:${i}`]! + sec(fps, 0.5), gain: 0.6 });
        });
        break;
      }
      case "world": {
        beats.title = start;
        many("country", scene.countries ?? [], start + sec(fps, 0.3));
        many("flow", scene.flows ?? [], start + sec(fps, 0.8));
        many("pin", scene.pins ?? [], start);
        for (const k of Object.keys(beats)) if (k.startsWith("country:")) sfx.push({ kind: "thump", frame: beats[k]!, gain: 0.3 });
        for (const k of Object.keys(beats)) if (k.startsWith("flow:")) sfx.push({ kind: "whoosh", frame: beats[k]!, gain: 0.35 });
        break;
      }
      case "usmap": {
        beats.title = start;
        many("state", scene.states ?? [], start + sec(fps, 0.3));
        for (const k of Object.keys(beats)) if (k.startsWith("state:")) sfx.push({ kind: "thump", frame: beats[k]!, gain: 0.3 });
        break;
      }
      case "objects": {
        const fill = sec(fps, scene.countSeconds ?? 1.6);
        many("stack", scene.stacks, start + sec(fps, 0.15));
        scene.stacks.forEach((_, i) => {
          // The figure counts with the stack: it has reached the reported value before the cut.
          beats[`stack:${i}`] = finishBy(beats[`stack:${i}`]!, fill / fps);
          beats[`stackEnd:${i}`] = clamp(beats[`stack:${i}`]! + fill);
          sfx.push({ kind: "thump", frame: beats[`stackEnd:${i}`]!, gain: 0.6 });
        });
        beats.per = start + sec(fps, 0.6);
        break;
      }
      case "illustration": {
        beats.draw = anchor("draw", scene.drawAt, start);
        beats.drawEnd = clamp(beats.draw + sec(fps, scene.drawSeconds ?? 1.6));
        beats.caption = clamp(beats.draw + sec(fps, 0.5));
        many("label", scene.labels ?? [], beats.drawEnd - sec(fps, 0.3));
        if (scene.magnify) {
          beats.magnify = anchor("magnify", scene.magnify.at, spread(words, 2, start, lastWord, gap)[1] ?? beats.drawEnd);
          sfx.push({ kind: "whoosh", frame: beats.magnify, gain: 0.3 });
        }
        break;
      }
      case "photo": {
        many("photo", scene.photos, start);
        scene.photos.forEach((_, i) => i > 0 && sfx.push({ kind: "thump", frame: beats[`photo:${i}`]!, gain: 0.3 }));
        break;
      }
      case "ending": {
        beats.title = start;
        beats.sources = clamp(start + sec(fps, 0.9));
        beats.question = clamp(start + sec(fps, 0.5));
        sfx.push({ kind: "shimmer", frame: start + sec(fps, 0.2), gain: 0.8 });
        break;
      }
    }

    // The swoosh: titles and chapters open with one; any scene may ask for one on a word.
    let swoosh: number | null = null;
    if (scene.swoosh) swoosh = anchor("swoosh", scene.swoosh, start);
    else if (scene.type === "title" && scene.kind !== "date") swoosh = clamp(start + sec(fps, 0.1));
    if (swoosh !== null) sfx.push({ kind: "whoosh", frame: swoosh, gain: 1 });
    if (scene.type === "title" && index > 0) swells.push(start);

    const cam = scene.camera;
    const def = DEFAULT_CAMERA[scene.type]!;
    const move = cam?.move ?? def.move;
    const camera: CameraTrack = {
      move,
      amount: cam?.amount ?? (move === def.move ? def.amount : move === "pull" ? def.amount * 1.5 : def.amount),
      degrees: cam?.degrees ?? def.degrees ?? 16,
      start: anchor("camera", cam?.at, start),
      end: anchor("cameraEnd", cam?.until, end),
      to: (cam?.to as Focus | undefined) ?? null,
      stops: (cam?.focus ?? []).map((f, i) => ({ frame: anchor(`focus:${i}`, f.at, start), focus: f as Focus })),
    };
    if (camera.end <= camera.start) camera.end = end;

    const prev = scenes[index - 1];
    const mode = defaultMode(scene);
    let layout = index % PAPER_LAYOUT_COUNT;
    if (prev && prev.layout === layout) layout = (layout + 1) % PAPER_LAYOUT_COUNT;
    scenes.push({ id: scene.id, type: scene.type, index, start, end, mode, layout, camera, swoosh, beats, rows });
  });

  // Effects: one at a time (a later one within 0.2 s of another is dropped, whooshes win), in order.
  const minGap = sec(fps, 0.2);
  const sorted = sfx.filter((c) => c.frame >= 0 && c.frame < timeline.totalFrames).sort((a, b) => a.frame - b.frame || (a.kind === "whoosh" ? -1 : 1));
  const kept: Sfx[] = [];
  for (const c of sorted) {
    const last = kept[kept.length - 1];
    if (last && c.frame - last.frame < minGap && c.kind !== "whoosh") continue;
    kept.push(c);
  }
  const lastScene = scenes[scenes.length - 1];
  const fadeOut = lastScene && lastScene.type === "ending" ? Math.max(lastScene.start, timeline.totalFrames - sec(fps, 1)) : timeline.totalFrames;
  return { fps, total: timeline.totalFrames, scenes, sfx: kept, swells, fadeOut, outside };
}

/** Every beat of a scene in time order, including its start: to find long stretches where nothing new lands. */
export function sceneBeats(s: SceneSchedule): number[] {
  return [s.start, ...Object.values(s.beats), ...s.rows, ...(s.swoosh !== null ? [s.swoosh] : []), ...s.camera.stops.map((x) => x.frame)].filter((f) => f >= s.start && f < s.end).sort((a, b) => a - b);
}

/** The scene on screen at `frame`. */
export function sceneAt(schedule: PaperSchedule, frame: number): SceneSchedule | undefined {
  let found = schedule.scenes[0];
  for (const s of schedule.scenes) if (frame >= s.start) found = s;
  return found;
}
