// Prints a legacy shorts-remotion content file migrated to a v1 spec.
//   npx tsx packages/formats/scripts/print-migrated.ts <content.json> [--sequential]
import { readFileSync } from "node:fs";
import { migrateLegacyContent } from "../src/legacy/migrate";

const [file, flag] = process.argv.slice(2);
if (!file) throw new Error("usage: print-migrated.ts <content.json> [--sequential]");
const spec = migrateLegacyContent(JSON.parse(readFileSync(file, "utf8")), { ids: flag === "--sequential" ? "sequential" : "random" });
console.log(JSON.stringify(spec, null, 2));
