// Defaults shared by the legacy styles (the four old formats).

import type { StyleSound } from "../types";

/** Kokoro (Apache-2.0) is the default narrator: free per clip, runs on CPU too. */
export const LEGACY_NARRATION: NonNullable<StyleSound["narration"]> = { voice: { provider: "kokoro", voiceId: "af_heart" }, speed: 1 };
