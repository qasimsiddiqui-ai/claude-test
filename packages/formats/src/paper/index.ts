import { KIND_RULES, parseDataTable, sanitizeSvg, type DataTable } from "@studio/assets";
import { newId, TimingSchema } from "@studio/video-spec";
import type { AssetIssue, CameraMove, StyleSource } from "../types";
import { CAMERA_MOVE_INFO } from "./camera";
import { checkPaper, PAPER_LENGTHS } from "./checks";
import { EXAMPLE_ASSETS, paperExampleSpec } from "./example";
import { paperGuide } from "./guide";
import { describeLineArt } from "./lineart";
import { PALETTE } from "./palette";
import { PAPER_ID, PAPER_VERSION, PaperSpecSchema, type PaperSpec } from "./schema";
import { PAPER_SOUND, PAPER_SOUND_RECIPE } from "./sound";
import { SFX_KINDS } from "./schedule";

export * from "./schema";
export * from "./camera";
export * from "./data";
export * from "./layout";
export * from "./palette";
export * from "./schedule";
export * from "./geo";
export * from "./lineart";
export { checkPaper, hasFigure, PAPER_LENGTHS, MAX_HIGHLIGHT_WORDS, MAX_STATIC_SECONDS } from "./checks";
export { paperExample, paperExampleSpec, EXAMPLE_ASSETS } from "./example";
export { PAPER_SOUND, PAPER_SOUND_RECIPE, ambientFromRecipe, type AmbientRecipe } from "./sound";
export { paperGuide } from "./guide";

const CAMERA_MOVES: CameraMove[] = CAMERA_MOVE_INFO.map((m) => ({ ...m, usedBy: ["<scene>.camera"] }));

/** What a data table offers a chart, for upload_asset's answer. */
export function describeTable(t: DataTable): { notes: string[]; issues: AssetIssue[] } {
  const numbers = t.columns.filter((c) => c.type === "number").map((c) => c.name);
  const label = t.columns.find((c) => c.type === "string" || c.type === "date")?.name ?? t.columns[0]?.name;
  const issues: AssetIssue[] = [];
  if (!numbers.length) issues.push({ severity: "warning", code: "paper.data_no_numbers", message: "The table has no number column: a chart has nothing to plot." });
  if (t.rows.length > 60) issues.push({ severity: "warning", code: "paper.data_long", message: `${t.rows.length} rows: a chart in a short reads at up to about 12 bars or 60 line points; pick a range with data.from / data.to.` });
  return {
    notes: [
      `Use it in a line, bars or share scene: "data": { "table": "asset:<id>", "label": "${label}", "columns": [${numbers.slice(0, 2).map((n) => `"${n}"`).join(", ")}] }.`,
      `Columns: ${t.columns.map((c) => `${c.name} (${c.type})`).join(", ")}; ${t.rows.length} rows. Style rows by label with data.rowStyle (tone, estimate, note, at).`,
    ],
    issues,
  };
}

export const paper: StyleSource<PaperSpec> = {
  id: PAPER_ID,
  version: PAPER_VERSION,
  name: "Paper",
  description:
    "A narrated investigative explainer on charcoal paper: neutral article cards with a yellow highlighter, line art with one accent, charts on real data with source lines, extruded line-art maps and objects, word-synced captions, a calm ambient bed.",
  status: "draft",
  legacy: false,
  sizes: (["9:16", "16:9", "1:1"] as const).map((size) => ({ size, ...PAPER_LENGTHS[size] })),
  cameraMoves: CAMERA_MOVES,
  sound: PAPER_SOUND,
  soundRecipe: PAPER_SOUND_RECIPE,
  effectCues: SFX_KINDS,
  wordAnchors: true,
  palette: { colors: PALETTE },
  assets: [
    {
      kind: "data",
      contentType: "application/json",
      maxBytes: KIND_RULES.data.maxBytes,
      description: "A data table (CSV or JSON) a line, bars or share scene plots: data.table, with label and columns.",
      restyle: "Drawn in the chart's own look: the label column on the axis, each number column a series in the style's tones; rows styled by label (rowStyle).",
      usedBy: ["line.data.table", "bars.data.table", "share.data.table"],
      example: { id: EXAMPLE_ASSETS.price, name: "Gold price (LBMA averages and spot)", value: { columns: [{ name: "period", type: "string" }, { name: "usd", type: "number" }], rows: [["2022", 1800], ["2023", 1941], ["2024", 2386], ["2025", 3431], ["2026 Q1", 4873], ["2026 Q2", 4506], ["2026 Q3", 4262], ["2026-12", 3664]] } },
      check(value) {
        const r = parseDataTable(typeof value === "string" ? value : JSON.stringify(value), "json");
        if (!r.ok || !r.table) return { ok: false, issues: r.issues };
        const d = describeTable(r.table);
        return { ok: true, issues: [...r.issues, ...d.issues], summary: { ...r.summary, notes: d.notes } };
      },
    },
    {
      kind: "svg",
      contentType: "image/svg+xml",
      maxBytes: KIND_RULES.svg.maxBytes,
      description: "A drawing an illustration scene shows as self-drawing line art: side, top or cut-away views, 20-300 elements, no text. Pure red (#FF0000) marks the part drawn in the accent.",
      restyle: "Every stroke one 3 px weight, drawn on; light fills become white shapes with grey lines, lines-only drawings become white lines (grey on light paper); red becomes the video's accent.",
      usedBy: ["illustration.svg"],
      check(value) {
        const r = sanitizeSvg(typeof value === "string" ? value : "");
        if (!r.ok || !r.svg) return { ok: false, issues: r.issues };
        const d = describeLineArt(r.svg);
        return { ok: true, issues: [...r.issues, ...d.warnings.map((m) => ({ severity: "warning" as const, code: "paper.lineart", message: m }))], summary: { notes: d.notes } };
      },
    },
    {
      kind: "image",
      contentType: "image/jpeg",
      maxBytes: 15 * 1024 * 1024,
      description: "A raster photo (JPEG, PNG, WebP) added with add_image or request_upload with its licence and author; a photo scene shows it in a paper frame with the credit printed on it.",
      restyle: "Not recoloured: framed in white paper with a soft shadow, a slow push, the credit along the frame; 2-3 photos drop in as tilted cards.",
      usedBy: ["photo.photos[].src"],
      check: () => ({ ok: true, issues: [] }),
    },
  ],
  restyleNotes(kind, bytes) {
    if (kind === "svg") {
      const d = describeLineArt(new TextDecoder().decode(bytes));
      return { notes: d.notes, issues: d.warnings.map((m) => ({ severity: "warning", code: "paper.lineart", message: m })) };
    }
    if (kind === "data") {
      const r = parseDataTable(bytes, "json");
      return r.table ? describeTable(r.table) : null;
    }
    return { notes: ["Paper draws no 3D models: use an illustration (SVG) or an objects scene instead."], issues: [{ severity: "warning", code: "paper.model_unused", message: "Paper scenes take no 3D model." }] };
  },
  schema: PaperSpecSchema,
  guide: paperGuide,
  example: paperExampleSpec,
  check: checkPaper,
  newSpec: (title) => ({
    specVersion: 1,
    format: { id: PAPER_ID, version: PAPER_VERSION },
    meta: {
      title,
      fps: 24,
      width: 1080,
      height: 1920,
      timing: TimingSchema.parse({ wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.25, endHoldSeconds: 2.2 }),
      accent: "coral",
    },
    scenes: [
      {
        id: newId("sc"),
        type: "stat",
        value: 42,
        format: { suffix: "%" },
        label: "The surprising figure",
        source: "Name of the source, date",
        lines: [{ id: newId("ln"), text: "Open on the one surprising fact, said in a sentence." }],
      },
      { id: newId("sc"), type: "title", title: "The *hook* title", lines: [{ id: newId("ln"), text: "Then ask the question the video answers." }] },
      {
        id: newId("sc"),
        type: "headline",
        outlet: "Outlet",
        date: "Jan 1, 2026",
        headline: "The verbatim headline of a real article",
        highlight: "real article",
        lines: [{ id: newId("ln"), text: "Show the evidence, and highlight the phrase that matters." }],
      },
      {
        id: newId("sc"),
        type: "ending",
        title: "The closing *line*",
        sources: ["Name of the source, date"],
        lines: [{ id: newId("ln"), text: "Close on what is clear, and what is not." }],
      },
    ],
  }),
};
