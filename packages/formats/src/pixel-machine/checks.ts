import { buildTimeline, checkSubtitles, sizeOf, stripMarkup, type Issue, type Size, type TimelineOptions } from "@studio/video-spec";
import { checkLength, checkNoEmoji } from "../shared/checks";
import type { LengthRange } from "../types";
import { FONT5_CHARS } from "./font";
import {
  cardBox,
  hudPlateRoom,
  hudPlateWidth,
  hudTagRoom,
  hudTagWidth,
  labelBox,
  LAYOUTS,
  plaqueBox,
  ribbonBox,
  SIGN_HANDLE_ROOM,
  signHandleWidth,
  stampWidth,
  titleLines,
  watermarkWidth,
} from "./layout";
import type { PartsObject } from "./parts";
import { DEFAULT_FLASH, sceneTimings } from "./schedule";
import type { PixelMachineScene, PixelMachineSpec } from "./schema";
import { SLAB_GLYPHS } from "./slab-font";
import { beatMissingLine, type Beat } from "./time";

/** Length ranges per size: Shorts run 25-60 s; YouTube can take a longer walk through a machine. */
export const PIXEL_MACHINE_LENGTHS: Record<Size, { lengthSeconds: LengthRange; targetSeconds: LengthRange }> = {
  "9:16": { lengthSeconds: { min: 20, max: 60 }, targetSeconds: { min: 25, max: 45 } },
  "16:9": { lengthSeconds: { min: 30, max: 240 }, targetSeconds: { min: 45, max: 150 } },
  "1:1": { lengthSeconds: { min: 20, max: 90 }, targetSeconds: { min: 25, max: 60 } },
};

/** Seconds per bar of the 120 BPM bed: a video that is a whole number of bars loops its music too. */
export const BAR_SECONDS = 2;

const SLAB = new Set(Object.keys(SLAB_GLYPHS[14]));
const PIXEL = new Set([...FONT5_CHARS]);

type Field = { path: (string | number)[]; sceneId?: string; lineId?: string };

/** Rules every Pixel Machine video must pass (the schema already passed). */
export function checkPixelMachine(spec: PixelMachineSpec, opts?: TimelineOptions): Issue[] {
  const issues: Issue[] = [];
  const size = sizeOf(spec.meta.width, spec.meta.height) ?? "9:16";
  const L = LAYOUTS[size];
  const range = PIXEL_MACHINE_LENGTHS[size];
  const push = (severity: Issue["severity"], code: string, message: string, at: Field) => issues.push({ severity, code, message, ...at });

  issues.push(...checkLength(spec, range.lengthSeconds, range.targetSeconds, opts));
  issues.push(...checkNoEmoji(spec));
  // Lines are answer ribbons, not spoken subtitles: keep the markup and emoji rules, measure the width ourselves.
  issues.push(
    ...checkSubtitles(spec, { maxChars: 200, words: { min: 1, max: 7 } })
      .filter((i) => i.code !== "subtitle.too_long" && i.code !== "subtitle.split_name")
      .map((i) => (i.code === "subtitle.word_count" ? { ...i, message: `${i.message.split(";")[0]}; Pixel Machine answers are at most about 6 words.` } : i)),
  );

  // Structure: hook first, follow last, chapters in order.
  if (spec.scenes[0]?.type !== "hook") push("error", "pixel.hook_first", "Start with a hook scene: the question card over the machine at work.", { path: ["scenes", 0, "type"] });
  const last = spec.scenes.length - 1;
  if (spec.scenes[last]?.type !== "follow") push("error", "pixel.follow_last", "End with a follow scene: the camera slides onto the FOLLOW sign and back to the opening pose.", { path: ["scenes", last, "type"] });
  spec.scenes.forEach((s, i) => {
    if (s.type === "hook" && i !== 0) push("error", "pixel.hook_first", "Only the first scene can be a hook.", { path: ["scenes", i, "type"], sceneId: s.id });
    if (s.type === "follow" && i !== last) push("error", "pixel.follow_last", "Only the last scene can be a follow scene.", { path: ["scenes", i, "type"], sceneId: s.id });
  });
  const chapters = spec.scenes.map((s, i) => ({ s, i })).filter((x): x is { s: Extract<PixelMachineScene, { type: "chapter" }>; i: number } => x.s.type === "chapter");
  chapters.forEach(({ s, i }, k) => {
    if (s.number !== k + 1) push("warning", "pixel.chapter_number", `Chapter ${k + 1} is numbered ${s.number}. Number chapters 1, 2, 3… in order.`, { path: ["scenes", i, "number"], sceneId: s.id });
    if (!stripMarkup(s.question).trim().endsWith("?")) push("warning", "pixel.question_mark", "Chapter titles are questions: end it with a question mark.", { path: ["scenes", i, "question"], sceneId: s.id });
    const words = stripMarkup(s.question).replace(/\n/g, " ").trim().split(/\s+/).length;
    if (words > 5) push("warning", "pixel.question_long", `"${stripMarkup(s.question)}" has ${words} words; chapter questions work at 2-4.`, { path: ["scenes", i, "question"], sceneId: s.id });
  });
  if (chapters.length === 0) push("warning", "pixel.no_chapters", "The formula is a chain of numbered questions: add chapter scenes (2-5 of them).", { path: ["scenes"] });
  if (chapters.length > 6) push("warning", "pixel.many_chapters", `${chapters.length} chapters: 2-5 keep each one about one idea.`, { path: ["scenes"] });

  // Every piece of text must fit its box in this size and be drawable by its face.
  const fitsSlab = (text: string, at: Field, what: string) => {
    const bad = [...stripMarkup(text).toUpperCase().replace(/\n/g, "")].filter((c) => !SLAB.has(c));
    if (bad.length) push("warning", "pixel.slab_chars", `The title face has no ${[...new Set(bad)].map((c) => `"${c}"`).join(", ")}; they show as blanks in ${what}.`, at);
  };
  const fitsPixel = (text: string, at: Field, what: string) => {
    const bad = [...stripMarkup(text).toUpperCase().replace(/\^/g, "")].filter((c) => !PIXEL.has(c));
    if (bad.length) push("warning", "pixel.pixel_chars", `The pixel face has no ${[...new Set(bad)].map((c) => `"${c}"`).join(", ")}; they show as blanks in ${what}.`, at);
  };
  const card = (title: string, at: Field, what: string) => {
    fitsSlab(title, at, what);
    const lines = titleLines(title);
    if (lines.length > 2) push("error", "pixel.title_lines", `${what} has ${lines.length} lines; cards take at most 2.`, at);
    const box = cardBox(title, L);
    if (box.width > L.card.maxWidth)
      push("error", "pixel.title_too_wide", `${what} "${stripMarkup(title).replace(/\n/g, " / ")}" draws ${box.width} px wide; the ${size} card allows ${L.card.maxWidth} px. Shorten it or break it into two lines with "\\n".`, at);
  };

  spec.scenes.forEach((s, i) => {
    const at = (...p: (string | number)[]): Field => ({ path: ["scenes", i, ...p], sceneId: s.id });
    if (s.type === "hook") {
      card(s.title, at("title"), "The hook title");
      if (titleLines(s.title).length < 2) push("warning", "pixel.hook_two_lines", 'The hook card reads best as two lines: "HOW DOES A\\n*DRILL* WORK?".', at("title"));
    }
    if (s.type === "chapter") card(s.question, at("question"), "The chapter question");
    if ((s.type === "machine" || s.type === "stat" || s.type === "follow") && s.title) card(s.title, at("title"), "The card");
    if (s.type === "stat" && s.stamp)
      s.stamp.forEach((w, k) => {
        fitsSlab(w, at("stamp", k), "the stamp");
        if (stampWidth(w) > L.stampMaxWidth) push("error", "pixel.stamp_too_wide", `Stamp word "${w}" draws ${stampWidth(w)} px; at most ${L.stampMaxWidth} px in ${size}.`, at("stamp", k));
      });
    if (s.type === "chapter" && s.flash && hudTagWidth(s.flash, L) > hudTagRoom(L))
      push("error", "pixel.flash_too_wide", `HUD flash "${s.flash}" is too wide for the tag pill (${hudTagWidth(s.flash, L)} of ${hudTagRoom(L)} px).`, at("flash"));

    s.lines.forEach((l, li) => {
      const box = ribbonBox(l.text, L);
      const f = { path: ["scenes", i, "lines", li, "text"], sceneId: s.id, lineId: l.id };
      fitsPixel(l.text, f, "the ribbon");
      if (box.width > L.ribbon.maxWidth)
        push("error", "pixel.ribbon_too_wide", `The ribbon "${stripMarkup(l.text)}" draws ${box.width} px wide; ${size} allows ${L.ribbon.maxWidth} px. Cut it to a few words.`, f);
    });
    (s.labels ?? []).forEach((l, k) => {
      fitsPixel(l.text, at("labels", k, "text"), "the label");
      const w = labelBox(l.text, L).width;
      if (w > L.labels.maxWidth) push("error", "pixel.label_too_wide", `Label "${l.text}" draws ${w} px wide; at most ${L.labels.maxWidth} px in ${size}.`, at("labels", k, "text"));
    });
    (s.plaques ?? []).forEach((pq, k) => {
      fitsPixel(pq.head, at("plaques", k, "head"), "the plaque");
      pq.steps.forEach((st, j) => {
        fitsPixel(st.value, at("plaques", k, "steps", j, "value"), "the plaque");
        if (st.sub) fitsPixel(st.sub, at("plaques", k, "steps", j, "sub"), "the plaque");
      });
      const w = plaqueBox(pq.head, pq.steps, L).width;
      if (w > L.plaqueMaxWidth) push("error", "pixel.plaque_too_wide", `The plaque "${pq.head}" draws ${w} px wide; at most ${L.plaqueMaxWidth} px in ${size}. Shorten its value or sub line.`, at("plaques", k));
    });
    (s.motions ?? []).forEach((m, k) => {
      if (m.type === "spin" && m.rate === undefined && m.travel === undefined)
        push("error", "pixel.spin_rate", "A spin needs a rate (per second) or a travel (how far in all).", at("motions", k));
    });
    s.hud?.steps.forEach((st, k) => {
      for (const t of [st.tag, st.flash])
        if (t && hudTagWidth(t, L) > hudTagRoom(L)) push("error", "pixel.hud_tag_too_wide", `HUD text "${t}" is too wide for the tag pill (${hudTagWidth(t, L)} of ${hudTagRoom(L)} px). Shorten it (e.g. "128X SLOW").`, at("hud", "steps", k));
    });

    // Beats that name lines the scene does not have.
    const beats: [Beat | undefined, (string | number)[]][] = [];
    for (const [k, l] of (s.labels ?? []).entries()) beats.push([l.at, ["labels", k, "at"]]);
    for (const [k, pq] of (s.plaques ?? []).entries()) beats.push([pq.at, ["plaques", k, "at"]]);
    for (const [k, m] of (s.motions ?? []).entries()) {
      beats.push([m.at, ["motions", k, "at"]]);
      if (m.type === "move" || m.type === "fade") beats.push([m.back, ["motions", k, "back"]]);
      if (m.type === "spin") beats.push([m.until, ["motions", k, "until"]]);
    }
    if (s.hud) beats.push([s.hud.at, ["hud", "at"]]);
    for (const k of ["explode", "xray", "workshop"] as const) {
      const v = s[k];
      if (v && typeof v === "object") beats.push([v.at, [k, "at"]]);
    }
    if (s.camera) (Array.isArray(s.camera) ? s.camera : [s.camera]).forEach((m, k) => beats.push([m.at, ["camera", ...(Array.isArray(s.camera) ? [k] : []), "at"]]));
    if (s.type === "stat") beats.push([s.stampAt, ["stampAt"]]);
    if (s.ribbonAt !== undefined && (Array.isArray(s.ribbonAt) ? s.ribbonAt : [s.ribbonAt]).some((b) => typeof b === "string" && b.startsWith("line")))
      push("warning", "pixel.ribbon_at_line", 'ribbonAt is measured before the lines move: use "start+…" or seconds, not a line beat.', at("ribbonAt"));
    for (const [b, p] of beats) {
      const missing = beatMissingLine(b, s.lines.length);
      if (missing) push("warning", "pixel.beat_line", `Beat "${b}" names line ${missing}, but this scene has ${s.lines.length} line(s); it lands on the last one.`, at(...p));
    }
  });

  const hud = spec.meta.hud;
  for (const t of [hud.tag, hud.flash ?? DEFAULT_FLASH])
    if (hudTagWidth(t, L) > hudTagRoom(L)) push("error", "pixel.hud_tag_too_wide", `HUD text "${t}" is too wide for the tag pill (${hudTagWidth(t, L)} of ${hudTagRoom(L)} px).`, { path: ["meta", "hud", "tag"] });
  if (hudPlateWidth(hud.plate) > hudPlateRoom(L)) push("error", "pixel.hud_plate_too_wide", `The plate label "${hud.plate}" is too wide: each of its two lines prints in ${hudPlateRoom(L)} px. Use two short words, e.g. "MOTOR RPM".`, { path: ["meta", "hud", "plate"] });
  if (signHandleWidth(spec.meta.handle) > SIGN_HANDLE_ROOM) push("error", "pixel.handle_too_wide", `The handle "${spec.meta.handle}" is too long for the FOLLOW sign.`, { path: ["meta", "handle"] });
  if (watermarkWidth(spec.meta.handle) > L.hud.width / 3) push("warning", "pixel.handle_long", "The handle is long for the HUD watermark.", { path: ["meta", "handle"] });

  // Ribbons moved with ribbonAt must still get time on screen.
  const t = buildTimeline(spec, opts);
  const shifted = sceneTimings(spec, t);
  spec.scenes.forEach((s, i) => {
    if (s.ribbonAt === undefined) return;
    const st = shifted[i]!;
    st.lines.forEach((l, k) => {
      const shown = ((st.lines[k + 1]?.startFrame ?? st.endFrame) - l.startFrame) / t.fps;
      if (shown < 1)
        push("warning", "pixel.ribbon_short", `With ribbonAt, ribbon ${k + 1} of this scene shows for only ${shown.toFixed(1)} s. Give it at least a second: add holdSeconds or move the beats.`, {
          path: ["scenes", i, "ribbonAt"],
          sceneId: s.id,
          lineId: l.lineId,
        });
    });
  });

  // The loop: a whole number of bars loops the music too.
  const seconds = t.totalFrames / t.fps;
  const extra = (BAR_SECONDS - (seconds % BAR_SECONDS)) % BAR_SECONDS;
  if (extra > 0.05 && extra < BAR_SECONDS - 0.05)
    push("warning", "pixel.loop_bars", `The video runs ${seconds.toFixed(2)} s. Add ${extra.toFixed(2)} s (the last scene's holdSeconds) so it is a whole number of ${BAR_SECONDS} s bars and the music loops with the picture.`, { path: ["scenes", last, "holdSeconds"] });
  return issues;
}

/**
 * Checks a spec against its object: every part a scene names must exist.
 * Runs where the object is at hand (the renderer, and the app when the asset is loaded).
 */
export function checkObjectRefs(spec: PixelMachineSpec, object: PartsObject): Issue[] {
  const ids = new Set(object.parts.map((p) => p.id));
  const issues: Issue[] = [];
  const known = [...ids].slice(0, 30).join(", ");
  spec.scenes.forEach((s, i) => {
    const refs: [string, (string | number)[]][] = [];
    (s.labels ?? []).forEach((l, k) => refs.push([l.part, ["labels", k, "part"]]));
    (s.plaques ?? []).forEach((pq, k) => refs.push([pq.part, ["plaques", k, "part"]]));
    (s.motions ?? []).forEach((m, k) => refs.push([m.part, ["motions", k, "part"]]));
    (s.show ?? []).forEach((p, k) => refs.push([p, ["show", k]]));
    (s.hide ?? []).forEach((p, k) => refs.push([p, ["hide", k]]));
    const cams = s.camera === undefined ? [] : Array.isArray(s.camera) ? s.camera : [s.camera];
    cams.forEach((m, k) => {
      for (const pose of [m.from, m.to]) if (typeof pose?.target === "string" && pose.target !== "object" && pose.target !== "sign") refs.push([pose.target, ["camera", k, "target"]]);
    });
    if (s.type === "hook" && typeof s.opening?.target === "string" && !["object", "sign"].includes(s.opening.target)) refs.push([s.opening.target, ["opening", "target"]]);
    for (const [id, p] of refs)
      if (!ids.has(id))
        issues.push({ severity: "error", code: "pixel.unknown_part", message: `"${id}" is not a part of ${object.name}. Its parts: ${known}${ids.size > 30 ? "…" : ""}.`, path: ["scenes", i, ...p], sceneId: s.id });
    (s.motions ?? []).forEach((m, k) => {
      const part = object.parts.find((p) => p.id === m.part);
      if (!part) return;
      if ((m.type === "screen" || m.type === "count") && part.kind !== "screen")
        issues.push({ severity: "error", code: "pixel.not_a_screen", message: `A ${m.type} motion needs a screen part; "${m.part}" is a ${part.kind}.`, path: ["scenes", i, "motions", k, "part"], sceneId: s.id });
      if (m.type === "digits" && part.kind !== "counter")
        issues.push({ severity: "error", code: "pixel.not_a_counter", message: `A digits motion needs a counter part; "${m.part}" is a ${part.kind}.`, path: ["scenes", i, "motions", k, "part"], sceneId: s.id });
      if (m.type === "spin" && m.unit === "teeth" && part.kind !== "gear")
        issues.push({ severity: "error", code: "pixel.not_a_gear", message: `Spinning in teeth needs a gear; "${m.part}" is a ${part.kind}.`, path: ["scenes", i, "motions", k, "unit"], sceneId: s.id });
    });
    if (s.explode !== undefined && !object.explode)
      issues.push({ severity: "warning", code: "pixel.no_explode", message: `${object.name} has no explode description, so explode does nothing.`, path: ["scenes", i, "explode"], sceneId: s.id });
  });
  return issues;
}
