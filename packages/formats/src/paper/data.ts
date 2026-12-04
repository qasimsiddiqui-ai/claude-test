// Chart data: a chart takes its numbers from a data asset (a CSV or JSON table
// uploaded with upload_asset kind "data", stored as { columns, rows }) or from
// rows written inline in the script. resolveRows turns either into the same
// rows the renderer draws; formatValue writes a number the way the chart shows
// it. Pure.

import { z } from "zod";
import { AnchorSchema } from "@studio/video-spec";
import type { DataTable } from "@studio/assets";
import { AssetRefSchema } from "../shared/schema";
import { ToneSchema, type Tone } from "./palette";

const label = z.string().min(1).max(32);

export const DataRowSchema = z
  .strictObject({
    label: label.describe('The row\'s label: a category ("China"), a year ("2022") or a date ("2026-01")'),
    value: z.number().optional().describe("Its value (one series). Give value or values"),
    values: z.array(z.number().nullable()).min(1).max(4).optional().describe("Its values, one per series (null: no value for that series)"),
    tone: ToneSchema.optional().describe("Overrides the series tone for this row: accent marks the one that matters"),
    estimate: z.boolean().optional().describe("An estimate, not a reported figure: drawn hatched and tagged ESTIMATE"),
    note: z.string().min(1).max(24).optional().describe('Shown instead of the formatted value, e.g. ">48 t" or "Jan-Sep"'),
    at: AnchorSchema.optional().describe("When this row lands (default: rows land one after another over the scene)"),
  })
  .describe("One row of data written in the script");
export type DataRow = z.infer<typeof DataRowSchema>;

export const RowStyleSchema = z
  .strictObject({
    label: label.describe("The label of the table row it styles"),
    tone: ToneSchema.optional(),
    estimate: z.boolean().optional(),
    note: z.string().min(1).max(24).optional(),
    at: AnchorSchema.optional(),
  })
  .describe("Styling for one row of a data asset, matched by its label");

export const DataSchema = z
  .strictObject({
    table: AssetRefSchema.optional().describe('A data asset ("asset:<id>", upload_asset kind "data": a CSV or JSON table). Give table or rows'),
    label: z.string().min(1).max(60).optional().describe("table: the column with the labels (default: the first text, date or year column)"),
    columns: z.array(z.string().min(1).max(60)).min(1).max(4).optional().describe("table: the number columns to plot, one per series (default: every number column but the label)"),
    from: label.optional().describe("table: the first label to keep (rows before it are dropped)"),
    to: label.optional().describe("table: the last label to keep"),
    rowStyle: z.array(RowStyleSchema).max(40).optional().describe("table: tone, estimate, note or anchor for rows by label"),
    rows: z.array(DataRowSchema).min(1).max(40).optional().describe("Inline rows, when the numbers are few: give table or rows"),
  })
  .refine((d) => Boolean(d.table) !== Boolean(d.rows), { message: "Give either `table` (a data asset) or `rows` (inline), not both or neither" })
  .describe("The chart's numbers: a data asset or inline rows");
export type ChartData = z.infer<typeof DataSchema>;

export const NumberFormatSchema = z
  .strictObject({
    prefix: z.string().max(4).optional().describe('Before the number: "$", "+", "~"'),
    suffix: z.string().max(8).optional().describe('After it: "%", " t", " bn"'),
    decimals: z.number().int().min(0).max(3).optional().describe("Digits after the point (default: as few as the data needs, at most 1)"),
    signed: z.boolean().optional().describe("Show + on positive values (changes, net buying)"),
  })
  .describe("How values are written");
export type NumberFormat = z.infer<typeof NumberFormatSchema>;

export type ResolvedRow = { label: string; values: (number | null)[]; tone?: Tone; estimate: boolean; note?: string; at?: z.infer<typeof AnchorSchema> };
export type Resolved = { rows: ResolvedRow[]; series: string[]; issues: string[] };

/** Rows of a chart, from inline rows or from its data asset (null while it is not loaded or in checks). */
export function resolveRows(data: ChartData, table: DataTable | null): Resolved {
  if (data.rows) {
    const width = Math.max(...data.rows.map((r) => r.values?.length ?? 1));
    const rows = data.rows.map((r) => ({
      label: r.label,
      values: r.values ? [...r.values, ...Array(width - r.values.length).fill(null)] : [r.value ?? null, ...Array(width - 1).fill(null)],
      tone: r.tone,
      estimate: Boolean(r.estimate),
      note: r.note,
      at: r.at,
    }));
    const issues = data.rows.filter((r) => r.value === undefined && !r.values).map((r) => `Row "${r.label}" has no value: give value or values.`);
    return { rows, series: Array.from({ length: width }, (_, i) => `series ${i + 1}`), issues };
  }
  if (!table) return { rows: [], series: data.columns ?? [], issues: [] };
  const issues: string[] = [];
  const idx = (name: string) => table.columns.findIndex((c) => c.name.toLowerCase() === name.toLowerCase());
  let li = data.label ? idx(data.label) : table.columns.findIndex((c) => c.type === "string" || c.type === "date");
  if (li < 0 && !data.label) li = 0;
  if (li < 0) issues.push(`The table has no column "${data.label}". Its columns: ${table.columns.map((c) => c.name).join(", ")}.`);
  const cols = (data.columns ?? table.columns.filter((c, i) => c.type === "number" && i !== li).map((c) => c.name)).map((name) => {
    const i = idx(name);
    if (i < 0) issues.push(`The table has no column "${name}". Its columns: ${table.columns.map((c) => c.name).join(", ")}.`);
    else if (table.columns[i]!.type !== "number") issues.push(`Column "${name}" is ${table.columns[i]!.type}, not numbers.`);
    return i;
  });
  if (!cols.length) issues.push("The table has no number column to plot.");
  if (issues.length) return { rows: [], series: data.columns ?? [], issues };
  const styles = new Map((data.rowStyle ?? []).map((s) => [s.label.toLowerCase(), s]));
  let rows: ResolvedRow[] = table.rows.map((r) => {
    const lab = String(r[li] ?? "");
    const st = styles.get(lab.toLowerCase());
    return {
      label: lab,
      values: cols.map((c) => (typeof r[c] === "number" ? (r[c] as number) : null)),
      tone: st?.tone,
      estimate: Boolean(st?.estimate),
      note: st?.note,
      at: st?.at,
    };
  });
  const pos = (lab: string | undefined) => (lab === undefined ? -1 : rows.findIndex((r) => r.label.toLowerCase() === lab.toLowerCase()));
  if (data.from !== undefined || data.to !== undefined) {
    const a = data.from === undefined ? 0 : pos(data.from);
    const b = data.to === undefined ? rows.length - 1 : pos(data.to);
    if (a < 0) issues.push(`No row is labelled "${data.from}".`);
    if (b < 0) issues.push(`No row is labelled "${data.to}".`);
    if (a >= 0 && b >= 0) rows = rows.slice(a, b + 1);
  }
  for (const s of data.rowStyle ?? []) if (!rows.some((r) => r.label.toLowerCase() === s.label.toLowerCase())) issues.push(`rowStyle names "${s.label}", which is not a row label.`);
  if (rows.length > 60) issues.push(`${rows.length} rows: a chart in a short reads at up to about 12 bars or 60 line points. Use from/to to keep the part that matters.`);
  return { rows, series: cols.map((c) => table.columns[c]!.name), issues };
}

/** A label as a position on a line chart's x axis: a year or a date as a year fraction, else null (evenly spaced). */
export function xValue(label: string): number | null {
  const s = label.trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s);
  if (m) return Number(m[1]) + (Number(m[2]) - 1) / 12 + (m[3] ? (Number(m[3]) - 1) / 365 : 0);
  const q = /^(\d{4})\s*Q([1-4])$/i.exec(s);
  if (q) return Number(q[1]) + (Number(q[2]) - 1) / 4 + 0.125;
  return null;
}

/** Decimals a set of values needs (0 or 1, more only when asked). */
export function decimalsFor(values: number[]): number {
  return values.some((v) => Math.abs(v - Math.round(v)) > 1e-9) ? 1 : 0;
}

/** A value as the chart writes it: thousands separators, the format's prefix and suffix. */
export function formatValue(v: number, fmt: NumberFormat = {}, decimals = fmt.decimals ?? 0): string {
  const sign = v < 0 ? "−" : fmt.signed && v > 0 ? "+" : "";
  const body = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${sign}${fmt.prefix ?? ""}${body}${fmt.suffix ?? ""}`;
}

/** A tidy axis: about `count` round ticks covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
