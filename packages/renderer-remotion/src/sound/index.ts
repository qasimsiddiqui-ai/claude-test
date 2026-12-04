// Sound at render: a style without narration gets a soundtrack generated from
// its sound recipe, synced to the video's schedule. Keyed by style id and
// version, like the compositions.

import { getStyle, pixelMachineStyle as pm } from "@studio/formats";
import { buildTimeline, type TimelineOptions, type VideoSpec } from "@studio/video-spec";
import { chiptune, encodeWav } from "./chiptune";

export { chiptune, encodeWav, SAMPLE_RATE, type Soundtrack } from "./chiptune";

/** WAV bytes of the generated soundtrack, or null when the style has none (narrated styles). */
export function soundtrackFor(spec: VideoSpec, opts: TimelineOptions = {}): Uint8Array | null {
  const key = `${spec.format.id}@${spec.format.version}`;
  if (key === "pixel-machine@1") {
    const style = getStyle(spec.format.id, spec.format.version);
    const recipe = style?.soundRecipe ? pm.chiptuneFromRecipe(style.soundRecipe) : pm.PIXEL_MACHINE_RECIPE;
    const schedule = pm.buildSchedule(spec as pm.PixelMachineSpec, buildTimeline(spec, opts));
    return encodeWav(chiptune(recipe, schedule));
  }
  return null;
}
