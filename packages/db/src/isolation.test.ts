// Guard: app tables may only be queried through workspaceRepo/systemRepo in this package.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..", "..", "..");
const scanDirs = ["apps/web/src", "apps/worker/src", "packages/formats/src", "packages/video-spec/src", "packages/assets/src"];

function walk(dir: string): string[] {
  let out: string[] = [];
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

describe("workspace isolation guard", () => {
  it("no code outside packages/db imports app table schema or drizzle query helpers on them", () => {
    const offenders: string[] = [];
    for (const d of scanDirs) {
      for (const file of walk(join(root, d))) {
        const src = readFileSync(file, "utf8");
        if (/from\s+["']@studio\/db\/schema["']/.test(src) || /from\s+["']drizzle-orm(\/[a-z-]+)?["']/.test(src)) {
          offenders.push(relative(root, file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
