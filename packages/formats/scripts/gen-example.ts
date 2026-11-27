// Regenerates src/<format>/example.ts from a legacy content file. Image paths
// become "asset:<file name without extension>", matching the fixture files of
// @studio/renderer-remotion (fixtures/<assetId>.<ext>).
//   npx tsx packages/formats/scripts/gen-example.ts <content.json> <news|versus> <ExportName> <TypeName>
import { readFileSync, writeFileSync } from "node:fs";
import { migrateLegacyContent } from "../src/legacy/migrate";

const [file, format, name, type] = process.argv.slice(2);
if (!file || !format || !name || !type) throw new Error("usage: gen-example.ts <content.json> <format> <ExportName> <TypeName>");
const spec = migrateLegacyContent(JSON.parse(readFileSync(file, "utf8")), {
  ids: "sequential",
  imageMap: (p) => `asset:${p.split("/").pop()!.replace(/\.[^.]+$/, "")}`,
});
const json = JSON.stringify(spec, null, 2).replace(/\u00a0/g, "\\u00a0");
const out = `// Generated from shorts-remotion ${file.split("/").pop()} by scripts/gen-example.ts, then kept by hand.\nimport type { ${type} } from "./schema";\n\nexport const ${name}: ${type} = ${json};\n`;
writeFileSync(new URL(`../src/${format}/example.ts`, import.meta.url), out);
console.log(`wrote src/${format}/example.ts`);
