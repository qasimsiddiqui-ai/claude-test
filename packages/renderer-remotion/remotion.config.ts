// Remotion Studio and CLI only (`npm run studio -w @studio/renderer-remotion`).
// The adapter (src/index.ts) passes its options to the Node APIs directly.
import { Config } from "@remotion/cli/config";

Config.setEntryPoint("src/remotion/index.ts");
Config.setPublicDir("fixtures");
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);
