// Prints the RSA pilot's script for one size: the style's example
// (packages/formats/src/pixel-machine/example.ts, rsaExample) pointed at the
// object uploaded to that pilot video. Its output is what was sent to
// validate_script and save_script over MCP (spec-<size>.json).
//
//   npx tsx videos/pilots/pixel-machine/make-spec.ts 9:16 asset:<id> > spec-9x16.json

import { pixelMachineStyle as pm } from "@studio/formats";
import { isSize } from "@studio/video-spec";

const size = process.argv[2] ?? "9:16";
if (!isSize(size)) throw new Error("size must be 9:16, 16:9 or 1:1");
process.stdout.write(`${JSON.stringify(pm.rsaExample(size, process.argv[3] ?? "asset:pixel-padlock"), null, 1)}\n`);
