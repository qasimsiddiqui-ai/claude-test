// Rules every Paper video must pass (the schema already passed): length per
// size, the narration's lines, the ending, text that fits its box in this
// size (measured with the renderer's own rules), a source line under every
// number on screen, the ILLUSTRATIVE tag on charts without data, highlights
// of at most 8 words that are really in the text, places the maps know, beats
// that land inside their scene, and something new on screen every few seconds.

import { buildTimeline, checkSubtitles, resolveAnchor, sizeOf, stripMarkup, type Issue, type Size, type TimelineOptions } from "@studio/video-spec";
import { checkHook, checkLength, checkNoEmoji } from "../shared/checks";
import type { LengthRange } from "../types";
import { resolveRows } from "./data";
import { closeNames, COUNTRIES, findCountry, findState, STATES } from "./geo";
import { fit, fitRules, layoutFor, statColumn, type FitRule } from "./layout";
import { buildSchedule, sceneBeats } from "./schedule";
import type { PaperScene, PaperSpec } from "./schema";

/** Shorts run 45-90 s; a 16:9 explainer may run to 10 minutes. */
export const PAPER_LENGTHS: Record<Size, { lengthSeconds: LengthRange; targetSeconds: LengthRange }> = {
  "9:16": { lengthSeconds: { min: 30, max: 120 }, targetSeconds: { min: 45, max: 95 } },
  "16:9": { lengthSeconds: { min: 30, max: 720 }, targetSeconds: { min: 60, max: 480 } },
  "1:1": { lengthSeconds: { min: 30, max: 120 }, targetSeconds: { min: 45, max: 95 } },
};

/** Most words a highlight may cover (the reference highlights 5-8). */
export const MAX_HIGHLIGHT_WORDS = 8;
/** Seconds a scene may go without anything new landing before the check warns. */
export const MAX_STATIC_SECONDS = 5;

type At = { path: (string | number)[]; sceneId?: string; lineId?: string };

/**
 * Does the text show a figure that needs a source? Years (1900-2099), dates,
 * ordinals like "Part 2" and act numbers do not; amounts, counts and percents do.
 */
export function hasFigure(text: string): boolean {
  const s = stripMarkup(text)
    .replace(/\b(19|20)\d{2}(s|-\d{2}(-\d{2})?)?\b/g, " ")
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/gi, " ")
    .replace(/\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, " ")
    .replace(/\b(part|chapter|act|no\.?|q)\s*\d{1,2}\b/gi, " ");
  return /\d/.test(s);
}

const words = (s: string) => stripMarkup(s).trim().split(/\s+/).filter(Boolean).length;

/** Text set in a box, for the fit check: [field path, the text, its rule]. */
function textFields(scene: PaperScene, R: ReturnType<typeof fitRules>, L: ReturnType<typeof layoutFor>): [(string | number)[], string, FitRule][] {
  const out: [(string | number)[], string, FitRule][] = [];
  const add = (path: (string | number)[], text: string | undefined, rule: FitRule) => text && out.push([path, text, rule]);
  switch (scene.type) {
    case "title": {
      const kind = scene.kind ?? "title";
      add(["title"], scene.title, kind === "term" ? R.title.term : kind === "date" ? R.title.date : R.title.title);
      add(["kicker"], scene.kicker?.toUpperCase(), R.title.kicker);
      add(["sub"], scene.sub, R.title.sub);
      break;
    }
    case "headline":
      add(["headline"], scene.headline, R.headline.headline);
      add(["body"], scene.body ? `“${scene.body}”` : undefined, R.headline.body);
      add(["outlet"], `${scene.outlet} · ${scene.date}${scene.byline ? ` · ${scene.byline}` : ""}`, R.headline.meta);
      (scene.stack ?? []).forEach((c, i) => add(["stack", i, "headline"], c.headline, R.headline.stack));
      break;
    case "quote":
      add(["quote"], `“${scene.quote}”`, R.quote.quote);
      add(["headline"], scene.headline, R.quote.headline);
      add(["speaker"], scene.speaker, R.quote.speaker);
      break;
    case "stat":
      add(["value"], `${scene.format?.prefix ?? ""}${scene.value.toLocaleString("en-US", { maximumFractionDigits: scene.format?.decimals ?? 3 })}${scene.format?.suffix ?? ""}`, { ...R.stat.value, width: Math.min(R.stat.value.width, statColumn(L, Boolean(scene.ring))) });
      add(["label"], scene.label, R.stat.label);
      add(["sub"], scene.sub?.toUpperCase(), R.stat.sub);
      add(["ring", "label"], scene.ring?.label?.toUpperCase(), R.stat.ring);
      break;
    case "line":
    case "bars":
    case "share":
      add(["title"], scene.title, R.chart.title);
      add(["source"], scene.source ? `Source: ${scene.source}` : undefined, R.chart.source);
      if (scene.data.rows && (scene.type === "bars" || scene.type === "share")) scene.data.rows.forEach((r, i) => add(["data", "rows", i, "label"], r.label, scene.type === "share" ? R.chart.segment : R.chart.rowLabel));
      if (scene.type === "line") (scene.marks ?? []).forEach((m, i) => add(["marks", i, "sub"], m.sub?.toUpperCase(), R.chart.markSub));
      break;
    case "timeline":
      add(["title"], scene.title, R.timeline.title);
      scene.events.forEach((e, i) => {
        add(["events", i, "date"], e.date, R.timeline.date);
        add(["events", i, "label"], e.label, R.timeline.label);
        add(["events", i, "sub"], e.sub?.toUpperCase(), R.timeline.sub);
      });
      break;
    case "world":
    case "usmap": {
      add(["title"], scene.title, R.map.title);
      const marks = scene.type === "world" ? (scene.countries ?? []) : (scene.states ?? []);
      const key = scene.type === "world" ? "countries" : "states";
      marks.forEach((c, i) => {
        add([key, i, "label"], c.label, R.map.label);
        add([key, i, "sub"], c.sub?.toUpperCase(), R.map.sub);
      });
      if (scene.type === "world") (scene.pins ?? []).forEach((p, i) => add(["pins", i, "label"], p.label, R.map.label));
      break;
    }
    case "objects":
      scene.stacks.forEach((s, i) => {
        add(["stacks", i, "label"], s.label, R.objects.label);
        add(["stacks", i, "sub"], s.sub?.toUpperCase(), R.objects.sub);
      });
      add(["perLabel"], scene.perLabel?.toUpperCase(), R.objects.per);
      break;
    case "illustration":
      add(["caption"], scene.caption, R.illustration.caption);
      add(["sub"], scene.sub?.toUpperCase(), R.illustration.sub);
      (scene.labels ?? []).forEach((l, i) => add(["labels", i, "text"], l.text, R.illustration.label));
      break;
    case "photo":
      scene.photos.forEach((p, i) => {
        add(["photos", i, "label"], p.label, R.photo.label);
        add(["photos", i, "credit"], p.credit, R.photo.credit);
      });
      break;
    case "ending":
      add(["title"], scene.title, R.ending.title);
      scene.sources.forEach((s, i) => add(["sources", i], s, R.ending.source));
      break;
  }
  return out;
}

/** Texts that show figures, per block: [path, text]. */
function figures(scene: PaperScene): [(string | number)[], string][] {
  const out: [(string | number)[], string][] = [];
  const add = (path: (string | number)[], t: string | undefined) => t && hasFigure(t) && out.push([path, t]);
  switch (scene.type) {
    case "title":
      add(["title"], scene.title);
      add(["sub"], scene.sub);
      add(["kicker"], scene.kicker);
      break;
    case "timeline":
      add(["title"], scene.title);
      scene.events.forEach((e, i) => (add(["events", i, "label"], e.label), add(["events", i, "sub"], e.sub)));
      break;
    case "world":
      (scene.countries ?? []).forEach((c, i) => (add(["countries", i, "label"], c.label), add(["countries", i, "sub"], c.sub)));
      (scene.flows ?? []).forEach((f, i) => add(["flows", i, "label"], f.label));
      (scene.pins ?? []).forEach((p, i) => add(["pins", i, "sub"], p.sub));
      break;
    case "usmap":
      (scene.states ?? []).forEach((c, i) => (add(["states", i, "label"], c.label), add(["states", i, "sub"], c.sub)));
      break;
    case "illustration":
      add(["caption"], scene.caption);
      add(["sub"], scene.sub);
      (scene.labels ?? []).forEach((l, i) => add(["labels", i, "text"], l.text));
      break;
    case "photo":
      scene.photos.forEach((p, i) => (add(["photos", i, "label"], p.label), add(["photos", i, "sub"], p.sub)));
      break;
  }
  return out;
}

export function checkPaper(spec: PaperSpec, opts?: TimelineOptions): Issue[] {
  const issues: Issue[] = [];
  const size = sizeOf(spec.meta.width, spec.meta.height) ?? "9:16";
  const L = layoutFor(size);
  const R = fitRules(L);
  const range = PAPER_LENGTHS[size];
  const push = (severity: Issue["severity"], code: string, message: string, at: At) => issues.push({ severity, code, message, ...at });

  issues.push(...checkLength(spec, range.lengthSeconds, range.targetSeconds, opts));
  issues.push(...checkNoEmoji(spec));
  // Lines are narration: captions page them, so only the word count, markup and emoji rules apply.
  issues.push(
    ...checkSubtitles(spec, { maxChars: 1000, words: { min: 3, max: 26 } })
      .filter((i) => i.code !== "subtitle.too_long" && i.code !== "subtitle.split_name")
      .map((i) => (i.code === "subtitle.word_count" ? { ...i, message: `${i.message.split(";")[0]}; a Paper line is one spoken sentence of about 6-22 words.` } : i)),
  );
  issues.push(...checkHook(spec, 4.5, opts));

  // Structure: the ending closes the video.
  const last = spec.scenes.length - 1;
  if (spec.scenes[last]?.type !== "ending") push("error", "paper.ending_last", "End the video with an ending scene: the closing title and the list of sources.", { path: ["scenes", last, "type"] });
  spec.scenes.forEach((s, i) => {
    if (s.type === "ending" && i !== last) push("error", "paper.ending_last", "Only the last scene can be an ending.", { path: ["scenes", i, "type"], sceneId: s.id });
  });
  for (let i = 2; i < spec.scenes.length; i++) {
    const [a, b, c] = [spec.scenes[i - 2]!, spec.scenes[i - 1]!, spec.scenes[i]!];
    if (a.type === b.type && b.type === c.type && c.type !== "headline")
      push("warning", "paper.monotone", `Three ${c.type} scenes in a row: alternate registers (evidence card, chart, map or object, line art) so something new lands.`, { path: ["scenes", i, "type"], sceneId: c.id });
  }

  const ending = spec.scenes[last]?.type === "ending" ? (spec.scenes[last] as Extract<PaperScene, { type: "ending" }>) : null;
  const listed = (ending?.sources ?? []).join(" | ").toLowerCase();

  spec.scenes.forEach((scene, si) => {
    const at = (...path: (string | number)[]): At => ({ path: ["scenes", si, ...path], sceneId: scene.id });

    // Text fits its box in this size.
    for (const [path, text, rule] of textFields(scene, R, L)) {
      const f = fit(stripMarkup(text), rule);
      if (!f.ok)
        push(
          "error",
          "paper.text_fit",
          `"${stripMarkup(text).slice(0, 60)}" does not fit in ${size}: at ${rule.min} px it needs ${f.lines.length} line(s) (at most ${rule.lines}) or ${Math.round(f.width)} px of ${rule.width}. Shorten it.`,
          at(...path),
        );
    }

    // Every number on screen has a source line.
    const sourced = "source" in scene && typeof scene.source === "string" && scene.source.trim().length > 0;
    if (!sourced) {
      const shown = figures(scene);
      if (shown.length) push("error", "paper.number_unsourced", `"${shown[0]![1]}" shows a figure: give the scene a source (it is drawn as a small "Source: …" line).`, at(...shown[0]![0]));
    }
    if (sourced && ending && "source" in scene && scene.source) {
      const head = scene.source.split(/[,:;(]/)[0]!.trim().toLowerCase();
      if (head.length > 2 && !listed.includes(head)) push("warning", "paper.source_unlisted", `"${scene.source.split(/[,:;(]/)[0]!.trim()}" is not in the ending's sources: list every source there.`, at("source"));
    }

    // Charts: real data with a source, or the ILLUSTRATIVE tag.
    if (scene.type === "line" || scene.type === "bars" || scene.type === "share") {
      if (!scene.source && !scene.illustrative) push("error", "paper.chart_unsourced", "A chart shows numbers: give its source, or mark a sketch with illustrative: true (it then carries the ILLUSTRATIVE tag).", at("source"));
      const r = resolveRows(scene.data, null);
      for (const m of r.issues) push("error", "paper.data", m, at("data"));
      if (scene.data.rowStyle && scene.data.rows) push("warning", "paper.data", "rowStyle styles the rows of a data asset; style inline rows on the rows themselves.", at("data", "rowStyle"));
      const width = scene.data.rows ? Math.max(...scene.data.rows.map((x) => x.values?.length ?? 1)) : (scene.data.columns?.length ?? null);
      if (width !== null && scene.type !== "share" && scene.series && scene.series.length !== width)
        push("error", "paper.series", `${scene.series.length} series are named but the data has ${width} value(s) per row.`, at("series"));
      if (scene.data.rows) {
        const labels = new Set(scene.data.rows.map((x) => x.label));
        if (labels.size !== scene.data.rows.length) push("error", "paper.data", "Two rows have the same label.", at("data", "rows"));
        if (scene.type === "line") {
          (scene.marks ?? []).forEach((m, i) => !labels.has(m.label) && push("error", "paper.data", `Mark ${i + 1} names "${m.label}", which is not a row label.`, at("marks", i, "label")));
          if (scene.change) for (const k of ["from", "to"] as const) if (!labels.has(scene.change[k])) push("error", "paper.data", `The change's ${k} "${scene.change[k]}" is not a row label.`, at("change", k));
          if (scene.data.rows.length < 2) push("error", "paper.data", "A line needs at least two points.", at("data", "rows"));
        }
        if (scene.type === "bars" && scene.data.rows.length > 12) push("warning", "paper.data", `${scene.data.rows.length} bars: a short reads up to about 10.`, at("data", "rows"));
        if (scene.type === "share" && scene.data.rows.some((x) => (x.value ?? x.values?.[0] ?? 0) < 0)) push("error", "paper.data", "Shares cannot be negative.", at("data", "rows"));
      }
    }

    // Highlights: at most 8 words, and the exact words of the text.
    const highlight = (phrase: string | undefined, textValue: string | undefined, field: string) => {
      if (!phrase || !textValue) return;
      if (words(phrase) > MAX_HIGHLIGHT_WORDS) push("error", "paper.highlight_long", `The highlight "${phrase}" is ${words(phrase)} words; highlight at most ${MAX_HIGHLIGHT_WORDS}.`, at(field));
      if (!textValue.includes(phrase)) push("error", "paper.highlight_missing", `"${phrase}" is not in the text it highlights. Copy the exact words (same case and punctuation).`, at(field));
    };
    if (scene.type === "headline") {
      highlight(scene.highlight, scene.headline, "highlight");
      highlight(scene.bodyHighlight, scene.body, "bodyHighlight");
      if (scene.bodyHighlight && !scene.body) push("error", "paper.highlight_missing", "bodyHighlight needs a body.", at("bodyHighlight"));
      if (!/\d/.test(scene.date)) push("warning", "paper.card_date", `"${scene.date}" does not look like a date: article cards show outlet · date as printed.`, at("date"));
      if (/\b(logo|masthead)\b/i.test(scene.outlet)) push("error", "paper.card_neutral", "Article cards are neutral re-typesets: write the outlet's name, never its logo or masthead.", at("outlet"));
    }
    if (scene.type === "quote") highlight(scene.highlight, scene.quote, "highlight");

    // Places the maps know.
    if (scene.type === "world") {
      const check = (name: string, path: (string | number)[]) => {
        if (!findCountry(name)) push("error", "paper.place_unknown", `The world map has no country "${name}".${closeNames(name, COUNTRIES).length ? ` Did you mean ${closeNames(name, COUNTRIES).join(", ")}?` : ""}`, at(...path));
      };
      (scene.countries ?? []).forEach((c, i) => check(c.country, ["countries", i, "country"]));
      (scene.flows ?? []).forEach((f, i) => (check(f.from, ["flows", i, "from"]), check(f.to, ["flows", i, "to"])));
      scene.camera?.focus?.forEach((f, i) => f.place && check(f.place, ["camera", "focus", i, "place"]));
      if (scene.camera?.to?.place) check(scene.camera.to.place, ["camera", "to", "place"]);
    }
    if (scene.type === "usmap") {
      const check = (name: string, path: (string | number)[]) => {
        if (!findState(name)) push("error", "paper.place_unknown", `The US map has no state "${name}".${closeNames(name, STATES).length ? ` Did you mean ${closeNames(name, STATES).join(", ")}?` : ""}`, at(...path));
      };
      (scene.states ?? []).forEach((c, i) => check(c.state, ["states", i, "state"]));
      scene.camera?.focus?.forEach((f, i) => f.place && check(f.place, ["camera", "focus", i, "place"]));
      if (scene.camera?.to?.place) check(scene.camera.to.place, ["camera", "to", "place"]);
    }

    // Camera moves need what they move to.
    const cam = scene.camera;
    if (cam?.move === "rack" && !cam.focus?.length) push("error", "paper.camera", "A rack move needs `focus`: the stops, each with its word anchor.", at("camera"));
    if (cam?.move === "pan" && !cam.to) push("error", "paper.camera", "A pan needs `to`: where it ends up.", at("camera"));
    if (cam && scene.type !== "world" && scene.type !== "usmap" && (cam.to?.place || cam.focus?.some((f) => f.place)))
      push("warning", "paper.camera", "`place` only moves a map's camera; use x and y on this block.", at("camera"));
    if (cam?.move === "orbit" && scene.type !== "world" && scene.type !== "usmap" && scene.type !== "objects")
      push("warning", "paper.camera", "orbit turns 3D scenes (maps, objects); on this block it acts as a drift.", at("camera", "move"));

    // Objects: a stack a 3D frame can draw.
    if (scene.type === "objects")
      scene.stacks.forEach((s, i) => {
        const count = Math.ceil(s.value / scene.per);
        if (count > 400) push("error", "paper.objects_many", `${count} objects in one stack; at most 400 (make each one stand for more: raise per).`, at("stacks", i, "value"));
        else if (count > 160) push("warning", "paper.objects_many", `${count} objects in one stack: about 20-120 read best; raise per.`, at("stacks", i, "value"));
        if (count < 1) push("warning", "paper.objects_few", "The stack holds no object: lower per.", at("stacks", i, "value"));
      });
  });

  // Beats land inside their scene, and something new lands every few seconds.
  const timeline = buildTimeline(spec, opts);
  const schedule = buildSchedule(spec, timeline);
  for (const o of schedule.outside) {
    const si = spec.scenes.findIndex((s) => s.id === o.sceneId);
    push("warning", "paper.beat_outside", `The anchor for "${o.key}" lands outside its scene, so it is held at the scene's edge. Anchor it on a word spoken while the scene is on screen.`, { path: ["scenes", si], sceneId: o.sceneId });
  }
  for (const s of schedule.scenes) {
    if (s.type === "ending") continue;
    // A data asset's rows are not known here (the table is not loaded), but their anchors are: count them.
    const scene = spec.scenes[s.index]!;
    const tableBeats =
      (scene.type === "line" || scene.type === "bars" || scene.type === "share") && scene.data.table
        ? (scene.data.rowStyle ?? []).flatMap((r) => {
            const a = r.at ? resolveAnchor(timeline, r.at) : null;
            return a && a.frame >= s.start && a.frame < s.end ? [a.frame] : [];
          })
        : [];
    const b = [...sceneBeats(s), ...tableBeats, s.end].sort((x, y) => x - y);
    let worst = 0;
    for (let i = 1; i < b.length; i++) worst = Math.max(worst, b[i]! - b[i - 1]!);
    if (worst / timeline.fps > MAX_STATIC_SECONDS)
      push(
        "warning",
        "paper.static",
        `Nothing new lands for ${(worst / timeline.fps).toFixed(1)} s in this ${s.type} scene. Anchor an element (a mark, a label, a highlight, a camera rack) to a word in the gap, or split the scene.`,
        { path: ["scenes", s.index], sceneId: s.id },
      );
  }
  return issues;
}
