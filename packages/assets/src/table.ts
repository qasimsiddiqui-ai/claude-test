// Data tables for charts: CSV (RFC 4180, header row) or JSON (an array of
// row objects, or { columns, rows }). Parsed into one stored shape, with each
// column's type, so the renderer reads every table the same way. Web APIs only.

import { error, warning, kb, type AssetIssue } from "./issues";

export const TABLE_LIMITS = { maxBytes: 1024 * 1024, maxRows: 10_000, maxColumns: 50, maxCell: 500 };
export type TableLimits = typeof TABLE_LIMITS;

export type Cell = string | number | boolean | null;
export type ColumnType = "number" | "string" | "boolean" | "date" | "empty";
/** The stored shape of a data asset (application/json). */
export type DataTable = { columns: { name: string; type: ColumnType }[]; rows: Cell[][] };
export type TableSummary = { rows: number; columns: { name: string; type: ColumnType }[]; source: "csv" | "json" };
export type TableResult = { ok: boolean; table: DataTable | null; issues: AssetIssue[]; summary: TableSummary | null };

class TableError extends Error {}

/** RFC 4180: quoted fields, "" inside quotes, CRLF or LF line ends. */
export function parseCsv(text: string, limits: TableLimits = TABLE_LIMITS): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const delim = sniffDelimiter(text);
  const endField = () => {
    if (field.length > limits.maxCell) throw new TableError(`A cell in row ${rows.length + 1} is longer than ${limits.maxCell} characters.`);
    row.push(field);
    field = "";
    if (row.length > limits.maxColumns) throw new TableError(`More than ${limits.maxColumns} columns.`);
  };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    if (rows.length > limits.maxRows + 1) throw new TableError(`More than ${limits.maxRows} rows.`);
    row = [];
  };
  while (i < text.length) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      if (field !== "") throw new TableError(`A quote in the middle of a cell in row ${rows.length + 1}.`);
      quoted = true;
    } else if (c === delim) endField();
    else if (c === "\n") endRow();
    else if (c === "\r") {
      if (text[i + 1] !== "\n") endRow();
    } else field += c;
    i++;
  }
  if (quoted) throw new TableError("A quoted cell is never closed.");
  if (field !== "" || row.length) endRow();
  return rows;
}

function sniffDelimiter(text: string): string {
  const first = text.slice(0, text.search(/\r?\n|$/));
  const counts = [",", ";", "\t"].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 1 ? counts[0]![0] : ",";
}

const NUMBER = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?([eE][-+]?\d+)?%?$/;
/** A date: 2019-03, 2019-03-01, or a date and time. A year alone reads as a number. */
const DATE = /^\d{4}-\d{2}(-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?)?$/;

function typeCell(raw: string): Cell {
  const s = raw.trim();
  if (s === "") return null;
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === "true";
  if (NUMBER.test(s) && /\d/.test(s) && !DATE.test(s)) {
    const n = Number(s.replace(/,/g, "").replace(/%$/, ""));
    if (Number.isFinite(n)) return n;
  }
  return s;
}

function columnType(values: Cell[]): ColumnType {
  const present = values.filter((v) => v !== null);
  if (!present.length) return "empty";
  if (present.every((v) => typeof v === "number")) return "number";
  if (present.every((v) => typeof v === "boolean")) return "boolean";
  if (present.every((v) => typeof v === "string" && DATE.test(v))) return "date";
  return "string";
}

function finish(header: string[], body: Cell[][], source: "csv" | "json", issues: AssetIssue[]): TableResult {
  const names = header.map((h, i) => h.trim() || `column ${i + 1}`);
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) issues.push(error("data.duplicate_column", `Column "${dup}" appears twice.`));
  if (!body.length) issues.push(error("data.empty", "The table has a header but no rows."));
  const columns = names.map((name, c) => ({ name, type: columnType(body.map((r) => r[c] ?? null)) }));
  // A string column whose cells are all numbers but one is usually a typo: say so.
  for (const [c, col] of columns.entries()) {
    if (col.type !== "string") continue;
    const vals = body.map((r) => r[c]).filter((v) => v !== null);
    const strings = vals.filter((v) => typeof v === "string");
    if (vals.length >= 4 && strings.length === 1) issues.push(warning("data.mixed_column", `Column "${col.name}" is numbers except "${String(strings[0]).slice(0, 40)}": it is read as text.`));
  }
  const ok = !issues.some((i) => i.severity === "error");
  return { ok, table: ok ? { columns, rows: body } : null, issues, summary: { rows: body.length, columns, source } };
}

/** Parse and check a CSV or JSON table. `format` comes from the content type or file name. */
export function parseDataTable(input: string | Uint8Array, format: "csv" | "json", limits: TableLimits = TABLE_LIMITS): TableResult {
  const size = typeof input === "string" ? new TextEncoder().encode(input).byteLength : input.byteLength;
  if (size > limits.maxBytes) return { ok: false, table: null, issues: [error("data.too_large", `The table is ${kb(size)}; at most ${kb(limits.maxBytes)}.`)], summary: null };
  let text: string;
  try {
    text = typeof input === "string" ? input : new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    return { ok: false, table: null, issues: [error("data.encoding", "The table is not valid UTF-8.")], summary: null };
  }
  text = text.replace(/^﻿/, "");
  const issues: AssetIssue[] = [];
  try {
    if (format === "csv") {
      const rows = parseCsv(text, limits);
      if (!rows.length) throw new TableError("The CSV is empty.");
      const [header, ...body] = rows;
      for (const [r, row] of body.entries()) {
        if (row.length !== header!.length) throw new TableError(`Row ${r + 2} has ${row.length} cells; the header has ${header!.length}.`);
      }
      if (body.length > limits.maxRows) throw new TableError(`More than ${limits.maxRows} rows.`);
      return finish(header!, body.map((r) => r.map(typeCell)), "csv", issues);
    }
    let v: unknown;
    try {
      v = JSON.parse(text);
    } catch (e) {
      throw new TableError(`Not valid JSON: ${(e as Error).message}`);
    }
    const cell = (x: unknown, where: string): Cell => {
      if (x === null || x === undefined) return null;
      if (typeof x === "number") {
        if (!Number.isFinite(x)) throw new TableError(`${where} is not a finite number.`);
        return x;
      }
      if (typeof x === "boolean") return x;
      if (typeof x === "string") {
        if (x.length > limits.maxCell) throw new TableError(`${where} is longer than ${limits.maxCell} characters.`);
        return x;
      }
      throw new TableError(`${where} is an object or list; cells hold text, numbers, true/false or null.`);
    };
    let header: string[];
    let body: Cell[][];
    if (Array.isArray(v)) {
      if (!v.every((r) => typeof r === "object" && r !== null && !Array.isArray(r))) throw new TableError("A JSON table is an array of row objects, or { columns, rows }.");
      header = [...new Set(v.flatMap((r) => Object.keys(r as object)))];
      body = v.map((r, i) => header.map((h) => cell((r as Record<string, unknown>)[h], `Row ${i + 1}, "${h}"`)));
    } else if (typeof v === "object" && v !== null && Array.isArray((v as { columns?: unknown }).columns) && Array.isArray((v as { rows?: unknown }).rows)) {
      const t = v as { columns: unknown[]; rows: unknown[] };
      header = t.columns.map((c, i) => (typeof c === "string" ? c : typeof c === "object" && c && typeof (c as { name?: unknown }).name === "string" ? (c as { name: string }).name : `column ${i + 1}`));
      body = t.rows.map((r, i) => {
        if (!Array.isArray(r) || r.length !== header.length) throw new TableError(`rows[${i}] must be a list of ${header.length} cells.`);
        return r.map((x, c) => cell(x, `rows[${i}][${c}]`));
      });
    } else throw new TableError("A JSON table is an array of row objects, or { columns, rows }.");
    if (header.length > limits.maxColumns) throw new TableError(`More than ${limits.maxColumns} columns.`);
    if (body.length > limits.maxRows) throw new TableError(`More than ${limits.maxRows} rows.`);
    return finish(header, body, "json", issues);
  } catch (e) {
    if (e instanceof TableError) return { ok: false, table: null, issues: [error("data.parse", e.message)], summary: null };
    throw e;
  }
}
