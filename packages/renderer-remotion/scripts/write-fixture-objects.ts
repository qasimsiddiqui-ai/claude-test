// Writes the style example objects into fixtures/ (asset id = file name):
//   npx tsx packages/renderer-remotion/scripts/write-fixture-objects.ts
// A test checks the files match the registry, so run this after changing an example object.

import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listStyles } from "@studio/formats";

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures");
for (const style of listStyles())
  for (const a of style.assets ?? []) {
    if (!a.example) continue;
    const file = path.join(fixtures, `${a.example.id}.json`);
    writeFileSync(file, `${JSON.stringify(a.example.value, null, 1)}\n`);
    console.log(`wrote ${file}`);
  }
