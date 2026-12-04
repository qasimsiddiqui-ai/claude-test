// The beat and cue schedule of a Pixel Machine video: one pure function from
// the spec and its timeline to every frame something happens on. The renderer
// draws from it, the sound recipe is synced to it (its `sfx` list), and the
// tests pin it. Nothing here knows about three.js or the canvas.

import type { SceneTiming, Timeline } from "@studio/video-spec";
import { cameraSegments, type CameraInput, type CameraSegment } from "./camera";
import type { Hud, Motion, PixelMachineScene, PixelMachineSpec } from "./schema";
import { beatFrame, type Beat, type Easing } from "./time";

export const SFX_KINDS = [
  "card",
  "ribbon",
  "label",
  "stepdown",
  "blip",
  "powerup",
  "whoosh",
  "slide",
  "tick",
  "ding",
  "buzz",
  "clunk",
  "unclunk",
  "rattle",
  "keyin",
  "ratchet",
  "drop",
  "whirr",
  "slam",
  "zap",
] as const;
export type SfxKind = (typeof SFX_KINDS)[number];
export type Sfx = { frame: number; kind: SfxKind; /** e.g. the step index of a tick, or the counter ratio of a step down */ value?: number; /** length of a sustained sound (whirr) */ seconds?: number };

export const DEFAULT_FLASH = "×2 FASTER!";
/** How long the HUD flash and pops last. */
export const FLASH_SECONDS = 0.33;
export const WIPE_SECONDS = 0.5;
export const X2_SECONDS = 0.7;
export const STAMP_SECONDS = 1.0;
export const GLINT_SECONDS = 0.45;

export type Card = { at: number; until: number; title: string; number: number | null };
export type Ribbon = { at: number; until: number; text: string; red: boolean };
export type PlaqueCue = { at: number; until: number; part: string; head: string; dy: number; /** Each step from its frame on; `sub` already carried over. */ steps: { frame: number; value: string; sub: string }[] };
/** A picture (an SVG asset) on a plate: `x` is its centre across the frame (0..1), `y` its centre in the safe area (0..1), `width` a share of the frame's width. */
export type PictureCue = { at: number; until: number; svg: string; head: string | null; side: "left" | "center" | "right"; y: number; width: number };
export type LabelCue = { at: number; until: number; text: string; part: string; side?: "left" | "right"; dy: number };
export type Change = { from: number; to: number; at: number; frames: number; easing: Easing };
/** An explode change: `parts` null means every part of the object's explode description. */
export type ExplodeChange = { to: number; at: number; /** null: the object's own explode timing */ frames: number | null; parts: string[] | null };
export type MotionCue = Motion & { start: number; end: number; /** frame it moves back to rest (move) */ backAt: number | null };
export type HudState = { frame: number; tag: string; counter: number; gauge: number };
export type HudFlash = { at: number; until: number; text: string };

export type SceneSchedule = {
  index: number;
  id: string;
  type: PixelMachineScene["type"];
  start: number;
  end: number;
  card: Card | null;
  ribbons: Ribbon[];
  wipe: number | null;
  labels: LabelCue[];
  plaques: PlaqueCue[];
  pictures: PictureCue[];
  explode: ExplodeChange | null;
  xray: Change;
  workshop: Change;
  stamp: { at: number; words: [string, string] } | null;
  motions: MotionCue[];
  show: string[];
  hide: string[];
};

export type VideoSchedule = {
  fps: number;
  total: number;
  scenes: SceneSchedule[];
  camera: CameraSegment[];
  hud: { plate: string; icon: NonNullable<Hud["icon"]>; states: HudState[]; flashes: HudFlash[] };
  /** Starts of the gold ×2 sprite. */
  x2: number[];
  /** The hook card and its first ribbon pop back in at this frame (the loop), or null. */
  loop: { at: number; card: Card; ribbon: Ribbon | null } | null;
  sfx: Sfx[];
  /** Frame ranges where the music drops its drums (dives). */
  quiet: [number, number][];
};

const sec = (s: number, fps: number) => Math.round(s * fps);

/** The camera of a follow scene: truck onto the sign, then glide back to the opening pose (the loop). */
function followCamera(scene: Extract<PixelMachineScene, { type: "follow" }>): CameraInput {
  const loop = scene.loop !== false;
  const moves = scene.camera === undefined ? [{ move: "truck" as const, to: { target: "sign", zoom: 1.5, yaw: -8, pitch: 6 } }] : Array.isArray(scene.camera) ? [...scene.camera] : [scene.camera];
  if (loop && moves[moves.length - 1]?.move !== "return") moves.push({ move: "return", at: "end-1.8" as Beat } as never);
  return moves as CameraInput;
}

/**
 * The timeline's scenes with each scene's lines moved by its `ribbonAt`: one
 * beat drops the first ribbon there and the others keep their reading-pace
 * spacing; a list gives each line its own beat (lines without one keep the
 * spacing from the line before). "lineN" beats then follow the ribbons. Lines
 * stay in order and inside the scene.
 */
export function sceneTimings(spec: PixelMachineSpec, timeline: Timeline): SceneTiming[] {
  return timeline.scenes.map((t, i) => {
    const scene = spec.scenes[i];
    if (!scene || scene.ribbonAt === undefined || t.lines.length === 0) return t;
    const beats = Array.isArray(scene.ribbonAt) ? scene.ribbonAt : [scene.ribbonAt];
    let shift = 0;
    let prev = t.startFrame - 1;
    const lines = t.lines.map((l, k) => {
      const b = beats[k];
      if (b !== undefined) shift = beatFrame(b, t, timeline.fps) - l.startFrame;
      const start = Math.min(t.endFrame - 1, Math.max(prev + 1, l.startFrame + shift));
      prev = start;
      return { ...l, startFrame: start, endFrame: Math.min(t.endFrame, Math.max(start + 1, start + (l.endFrame - l.startFrame))) };
    });
    return { ...t, lines };
  });
}

/** The schedule of a valid spec, given its timeline (from @studio/video-spec's buildTimeline). */
export function buildSchedule(spec: PixelMachineSpec, timeline: Timeline): VideoSchedule {
  const fps = timeline.fps;
  const total = timeline.totalFrames;
  const sfx: Sfx[] = [];
  const x2: number[] = [];
  const flashes: HudFlash[] = [];
  const quiet: [number, number][] = [];
  const hudStates: HudState[] = [{ frame: 0, tag: spec.meta.hud.tag, counter: spec.meta.hud.counter, gauge: spec.meta.hud.gauge }];
  const chapterFlash = spec.meta.hud.flash ?? DEFAULT_FLASH;
  const timings = sceneTimings(spec, timeline);

  let xray = 0;
  let workshop = 1;

  const scenes: SceneSchedule[] = spec.scenes.map((scene, index) => {
    const t: SceneTiming = timings[index]!;
    const start = t.startFrame;
    const end = t.endFrame;
    const at = (b: Beat | undefined, fallback: Beat = "start") => beatFrame(b, t, fps, fallback);

    // Cards and ribbons.
    let card: Card | null = null;
    let wipe: number | null = null;
    if (scene.type === "hook") card = { at: index === 0 ? start - 12 : start, until: end, title: scene.title, number: null };
    else if (scene.type === "chapter") {
      wipe = start;
      card = { at: start + 4, until: end, title: scene.question, number: scene.number };
      flashes.push({ at: start, until: start + sec(FLASH_SECONDS, fps), text: scene.flash ?? chapterFlash });
      x2.push(start);
      sfx.push({ frame: Math.max(0, start - 3), kind: "whoosh" }, { frame: start, kind: "powerup" });
    } else if ("title" in scene && scene.title) card = { at: start, until: end, title: scene.title, number: null };
    if (card && card.at >= 0) sfx.push({ frame: card.at, kind: "card" });

    const red = scene.type === "hook" || scene.type === "stat" || scene.type === "follow";
    const ribbons: Ribbon[] = t.lines.map((l, i) => {
      let a = l.startFrame;
      if (i === 0) a = scene.type === "hook" && index === 0 ? start - 9 : Math.max(a, (card?.at ?? start) + sec(0.5, fps));
      return { at: a, until: end, text: l.text, red };
    });
    ribbons.forEach((r, i) => {
      if (i < ribbons.length - 1) r.until = Math.max(r.at + 1, ribbons[i + 1]!.at);
      if (r.at >= 0) sfx.push({ frame: r.at, kind: "ribbon" });
    });

    // Labels type on one at a time.
    const labels: LabelCue[] = (scene.labels ?? []).map((l, i) => ({
      at: l.at !== undefined ? at(l.at) : Math.min(end - 1, (card?.at ?? start) + sec(0.6 + i * 0.3, fps)),
      until: end,
      text: l.text,
      part: l.part,
      side: l.side,
      dy: l.dy ?? 0,
    }));
    for (const l of labels) sfx.push({ frame: l.at, kind: "label" });

    // Plaques pop in, then step.
    const plaques: PlaqueCue[] = (scene.plaques ?? []).map((pq) => {
      const a = pq.at !== undefined ? at(pq.at) : Math.min(end - 1, (card?.at ?? start) + sec(0.6, fps));
      const every = Math.max(1, sec(pq.every ?? 0.6, fps));
      let sub = "";
      const steps = pq.steps.map((st, k) => {
        sub = st.sub ?? sub;
        return { frame: Math.min(end - 1, a + k * every), value: st.value, sub };
      });
      sfx.push({ frame: a, kind: "label" });
      steps.slice(1).forEach((st) => sfx.push({ frame: st.frame, kind: "blip" }));
      return { at: a, until: end, part: pq.part, head: pq.head, dy: pq.dy ?? 0, steps };
    });

    // Pictures pop in like cards.
    const pictures: PictureCue[] = (scene.pictures ?? []).map((p) => {
      const a = p.at !== undefined ? at(p.at) : Math.min(end - 1, (card?.at ?? start) + sec(0.6, fps));
      sfx.push({ frame: a, kind: "card" });
      return { at: a, until: p.until !== undefined ? Math.max(a + 1, at(p.until)) : end, svg: p.svg, head: p.head ?? null, side: p.side ?? "center", y: p.y ?? 0.25, width: p.width ?? 0.62 };
    });

    // State that carries from scene to scene.
    const changeOf = (v: boolean | { to: boolean; at?: Beat; seconds?: number } | undefined, current: number, defSeconds: number): Change => {
      if (v === undefined) return { from: current, to: current, at: start, frames: 0, easing: "linear" };
      const o = typeof v === "object" ? v : { to: v };
      return { from: current, to: o.to ? 1 : 0, at: at(o.at), frames: sec(o.seconds ?? defSeconds, fps), easing: "linear" };
    };
    let ex: ExplodeChange | null = null;
    if (scene.explode !== undefined) {
      const o = typeof scene.explode === "number" ? { to: scene.explode } : scene.explode;
      ex = { to: o.to, at: at("at" in o ? o.at : undefined), frames: "seconds" in o && o.seconds !== undefined ? sec(o.seconds, fps) : null, parts: ("parts" in o && o.parts) || null };
      sfx.push({ frame: ex.at, kind: "slide" });
    }
    const xr = changeOf(scene.xray, xray, 0.6);
    const ws = changeOf(scene.workshop, workshop, 0.8);
    if (xr.to > xr.from) sfx.push({ frame: xr.at, kind: "zap" });
    xray = xr.to;
    workshop = ws.to;

    // HUD steps.
    if (scene.hud) {
      const first = at(scene.hud.at);
      const every = sec(scene.hud.every ?? 0.3, fps);
      scene.hud.steps.forEach((s, i) => {
        const frame = Math.min(end - 1, first + i * every);
        const prev = hudStates[hudStates.length - 1]!;
        const next = { frame, tag: s.tag ?? prev.tag, counter: s.counter ?? prev.counter, gauge: s.gauge ?? prev.gauge };
        hudStates.push(next);
        if (s.flash) {
          flashes.push({ at: frame, until: frame + sec(FLASH_SECONDS, fps), text: s.flash });
          x2.push(frame);
          sfx.push({ frame, kind: "powerup" });
        } else if (next.counter < prev.counter || next.gauge < prev.gauge) sfx.push({ frame, kind: "stepdown", value: next.gauge / 12 });
        else sfx.push({ frame, kind: "blip" });
      });
    }

    // Stamp.
    let stamp: SceneSchedule["stamp"] = null;
    if (scene.type === "stat" && scene.stamp) {
      stamp = { at: at(scene.stampAt, "line1+0.5"), words: scene.stamp };
      sfx.push({ frame: stamp.at, kind: "slam" });
    }

    // Motions.
    const motions: MotionCue[] = (scene.motions ?? []).map((m) => {
      const s0 = at(m.at);
      let e = end;
      let backAt: number | null = null;
      switch (m.type) {
        case "spin":
          e = m.until !== undefined ? at(m.until) : end;
          if (m.sound) sfx.push({ frame: s0, kind: m.sound, seconds: (e - s0) / fps });
          break;
        case "move":
          e = s0 + sec(m.seconds ?? 0.5, fps);
          backAt = m.back !== undefined ? at(m.back) : null;
          if (m.sound) sfx.push({ frame: s0, kind: m.sound });
          break;
        case "screen": {
          const every = sec(m.every ?? 0.1, fps) || 1;
          e = s0 + every * m.values.length;
          if (m.sound) sfx.push({ frame: s0, kind: m.sound });
          else m.values.forEach((_, k) => k > 0 && sfx.push({ frame: s0 + k * every, kind: "tick", value: k }));
          sfx.push({ frame: e, kind: m.blink ? "buzz" : "ding" });
          break;
        }
        case "count":
          e = s0 + sec(m.seconds ?? 2, fps);
          sfx.push({ frame: s0, kind: m.sound ?? "whirr", seconds: (e - s0) / fps }, { frame: e, kind: "ding" });
          break;
        case "shake":
          e = s0 + sec(m.seconds ?? 0.6, fps);
          sfx.push({ frame: s0, kind: m.sound ?? "rattle" });
          break;
        case "flash":
          e = s0 + sec(m.seconds ?? 0.3, fps);
          if (m.sound) sfx.push({ frame: s0, kind: m.sound });
          break;
        case "fade":
          e = s0 + sec(m.seconds ?? 0.6, fps);
          backAt = m.back !== undefined ? at(m.back) : null;
          if (m.sound) sfx.push({ frame: s0, kind: m.sound });
          break;
        case "glint": {
          e = m.every ? end : s0 + sec(GLINT_SECONDS, fps);
          const step = m.every ? Math.max(1, sec(m.every, fps)) : Infinity;
          if (m.sound) for (let f = s0; f < e; f += step) sfx.push({ frame: f, kind: m.sound });
          break;
        }
        case "digits": {
          const every = Math.max(1, sec(m.every ?? 0.6, fps));
          e = end;
          m.values.forEach((_, k) => k > 0 && sfx.push({ frame: Math.min(end - 1, s0 + k * every), kind: "tick", value: k }));
          sfx.push({ frame: s0, kind: m.sound ?? "whirr", seconds: (end - s0) / fps });
          break;
        }
      }
      return { ...m, start: s0, end: Math.max(s0 + 1, e), backAt };
    });

    const cam = scene.type === "follow" ? followCamera(scene) : scene.camera;
    const camMoves = cam === undefined ? [] : Array.isArray(cam) ? cam : [cam];
    for (const m of camMoves) if (m.move === "dive") quiet.push([at(m.at), m.seconds ? at(m.at) + sec(m.seconds, fps) : end]);

    return {
      index,
      id: scene.id,
      type: scene.type,
      start,
      end,
      card,
      ribbons,
      wipe,
      labels,
      plaques,
      pictures,
      explode: ex,
      xray: xr,
      workshop: ws,
      stamp,
      motions,
      show: scene.show ?? [],
      hide: scene.hide ?? [],
    };
  });

  const hook = spec.scenes[0]?.type === "hook" ? spec.scenes[0] : undefined;
  const camera = cameraSegments(
    spec.scenes.map((s, i) => ({ camera: s.type === "follow" ? followCamera(s) : s.camera, timing: timings[i]! })),
    fps,
    total,
    hook?.opening,
  );

  // The loop: the hook card and its first ribbon pop back for the last second.
  const last = spec.scenes[spec.scenes.length - 1];
  let loop: VideoSchedule["loop"] = null;
  const first = scenes[0];
  if (last?.type === "follow" && last.loop !== false && first?.card) {
    const a = Math.max(scenes[scenes.length - 1]!.start, total - sec(1.0, fps));
    const r0 = first.ribbons[0];
    loop = { at: a, card: { ...first.card, at: a, until: total + 1 }, ribbon: r0 ? { ...r0, at: a + sec(0.3, fps), until: total + 1 } : null };
    sfx.push({ frame: a, kind: "card" });
  }

  sfx.sort((a, b) => a.frame - b.frame);
  return {
    fps,
    total,
    scenes,
    camera,
    hud: { plate: spec.meta.hud.plate, icon: spec.meta.hud.icon ?? "bolt", states: hudStates, flashes },
    x2,
    loop,
    sfx: sfx.filter((s) => s.frame >= 0 && s.frame < total),
    quiet,
  };
}

/** The HUD at a frame: the current state, the previous counter (for the odometer roll) and the flash text, if any. */
export function hudAt(s: VideoSchedule["hud"], frame: number) {
  let i = 0;
  for (let k = 0; k < s.states.length; k++) if (s.states[k]!.frame <= frame) i = k;
  const cur = s.states[i]!;
  const prev = s.states[Math.max(0, i - 1)]!;
  const flash = s.flashes.find((f) => frame >= f.at && frame < f.until)?.text ?? null;
  return { ...cur, prevCounter: i === 0 ? cur.counter : prev.counter, since: frame - cur.frame, flash };
}

/**
 * How far one part is exploded at a frame: the latest explode change that
 * moves it, from where the previous one left it. The renderer adds the part's
 * order stagger and easing (it knows the object's explode timing).
 */
export function explodeStateAt(s: VideoSchedule, frame: number, part: string): { from: number; to: number; at: number; frames: number | null } {
  let state = { from: 0, to: 0, at: 0, frames: 0 as number | null };
  for (const sc of s.scenes) {
    const c = sc.explode;
    if (!c || c.at > frame) continue;
    if (c.parts && !c.parts.includes(part)) continue;
    state = { from: state.to, to: c.to, at: c.at, frames: c.frames };
  }
  return state;
}

/** The scene schedule a frame falls in. */
export const sceneAt = (s: VideoSchedule, frame: number): SceneSchedule => s.scenes.find((x) => frame >= x.start && frame < x.end) ?? s.scenes[s.scenes.length - 1]!;

/** Live digits of a `digits` motion at a frame: the step in effect, easing from the previous one over 0.45 s. */
export function digitsAt(m: Extract<MotionCue, { type: "digits" }>, frame: number, fps: number): { now: number; prev: number; grow: number } {
  const every = Math.max(1, Math.round((m.every ?? 0.6) * fps));
  const k = Math.max(0, Math.min(m.values.length - 1, Math.floor((frame - m.start) / every)));
  const now = m.values[k]!;
  const prev = k > 0 ? m.values[k - 1]! : now;
  const since = frame - (m.start + k * every);
  const u = Math.min(1, Math.max(0, since / Math.max(1, Math.round(0.45 * fps))));
  return { now, prev, grow: 1 - Math.pow(1 - u, 3) };
}

/** Turns a spin motion has made by a frame: a linear ramp up and down (0.3 s) around a steady middle; with `travel`, exactly that far by `until`. */
export function spinTurns(m: Extract<MotionCue, { type: "spin" }>, frame: number, fps: number, teeth: number): number {
  const len = m.end - m.start;
  const ramp = Math.min(Math.round(0.3 * fps), Math.floor(len / 2));
  const t = Math.min(Math.max(frame, m.start), m.end) - m.start;
  let travelled = t;
  if (ramp > 0) {
    if (t < ramp) travelled = (t * t) / (2 * ramp);
    else if (t > len - ramp) travelled = len - ramp - (len - t) ** 2 / (2 * ramp);
    else travelled = t - ramp / 2;
  }
  const per = m.unit === "teeth" ? teeth : 1;
  if (m.travel !== undefined) {
    const full = Math.max(1, len - ramp);
    return (m.travel * (travelled / full)) / per;
  }
  return ((m.rate ?? 0) * (travelled / fps)) / per;
}
