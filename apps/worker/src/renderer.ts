// The renderer is loaded lazily so a worker that only does voice still starts
// when Remotion (or Chrome) is missing or broken on this machine.

import type { Renderer } from "@studio/video-spec";
import { errorMessage, type Logger } from "./log";

export type RendererOptions = {
  /** Parallel frames for Remotion; undefined lets the renderer decide. */
  concurrency?: number;
  /** Extra shared libraries headless Chrome needs (prepended to LD_LIBRARY_PATH). */
  chromiumLibPath?: string;
};

type RendererModule = { createRemotionRenderer(opts?: RendererOptions): Renderer };

// A variable specifier keeps TypeScript and bundlers from resolving the package
// eagerly: the worker typechecks and runs even if the renderer does not.
const RENDERER_PACKAGE = "@studio/renderer-remotion";

export async function loadRenderer(opts: RendererOptions, log: Logger): Promise<Renderer | null> {
  try {
    const mod = (await import(RENDERER_PACKAGE)) as Partial<RendererModule>;
    if (typeof mod.createRemotionRenderer !== "function") {
      throw new Error(`${RENDERER_PACKAGE} does not export createRemotionRenderer`);
    }
    const r = mod.createRemotionRenderer(opts);
    log.info("renderer loaded", { renderer: r.id, version: r.version, formats: r.formats().map((f) => `${f.id}@${f.versions.join("/")}`).join(",") });
    return r;
  } catch (err) {
    log.error("renderer failed to load; stills and render jobs are disabled on this worker", { error: errorMessage(err) });
    return null;
  }
}
