import { describe, expect, it } from "vitest";
import { parseCsv, parseDataTable, TABLE_LIMITS } from "./table";

describe("data tables", () => {
  it("parses RFC 4180 CSV: quotes, doubled quotes, commas and newlines in cells, CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n"multi\nline",2\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["multi\nline", "2"],
    ]);
    expect(parseCsv("a;b\n1;2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("types columns: numbers (with thousands and percent), booleans, dates, text, empty", () => {
    const r = parseDataTable("year,gold,share,listed,when,note,blank\n2019,\"1,250.5\",12%,true,2019-03-01,first,\n2020,1300,13%,false,2020-03-01,,\n", "csv");
    expect(r.ok).toBe(true);
    expect(r.table!.columns).toEqual([
      { name: "year", type: "number" },
      { name: "gold", type: "number" },
      { name: "share", type: "number" },
      { name: "listed", type: "boolean" },
      { name: "when", type: "date" },
      { name: "note", type: "string" },
      { name: "blank", type: "empty" },
    ]);
    expect(r.table!.rows[0]).toEqual([2019, 1250.5, 12, true, "2019-03-01", "first", null]);
    expect(r.summary).toMatchObject({ rows: 2, source: "csv" });
  });

  it("takes JSON as row objects or { columns, rows }", () => {
    const a = parseDataTable(JSON.stringify([{ country: "PK", tonnes: 64.7 }, { country: "IN", tonnes: 822 }]), "json");
    expect(a.table).toEqual({ columns: [{ name: "country", type: "string" }, { name: "tonnes", type: "number" }], rows: [["PK", 64.7], ["IN", 822]] });
    const b = parseDataTable(JSON.stringify({ columns: ["x", { name: "y" }], rows: [[1, 2], [3, null]] }), "json");
    expect(b.table!.columns.map((c) => c.name)).toEqual(["x", "y"]);
  });

  it("refuses ragged rows, nested values, duplicates, empty tables and oversize input", () => {
    expect(parseDataTable("a,b\n1\n", "csv").issues[0]!.message).toMatch(/Row 2 has 1 cells/);
    expect(parseDataTable('a,b\n"open,1\n', "csv").issues[0]!.message).toMatch(/never closed/);
    expect(parseDataTable(JSON.stringify([{ a: { b: 1 } }]), "json").issues[0]!.message).toMatch(/object or list/);
    expect(parseDataTable("a,a\n1,2\n", "csv").issues[0]!.code).toBe("data.duplicate_column");
    expect(parseDataTable("a,b\n", "csv").issues[0]!.code).toBe("data.empty");
    expect(parseDataTable(JSON.stringify({ rows: 1 }), "json").ok).toBe(false);
    expect(parseDataTable("a\n" + "1\n".repeat(20), "csv", { ...TABLE_LIMITS, maxRows: 10 }).issues[0]!.message).toMatch(/More than 10 rows/);
    expect(parseDataTable("x".repeat(2000), "csv", { ...TABLE_LIMITS, maxBytes: 1000 }).issues[0]!.code).toBe("data.too_large");
  });

  it("warns about a number column with one stray text cell", () => {
    const r = parseDataTable("v\n1\n2\nn/a\n4\n", "csv");
    expect(r.ok).toBe(true);
    expect(r.issues.map((i) => i.code)).toEqual(["data.mixed_column"]);
  });
});
