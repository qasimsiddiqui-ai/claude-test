// Renderer adapter: implements the Renderer interface of @studio/video-spec with
// Remotion. Node only. The bundle is built once (lazily) and one headless
// browser is reused for every render until close().

import { existsSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import {
  getVideoMetadata,
  makeCancelSignal,
  openBrowser,
  renderMedia,
  renderStill,
  selectComposition,
  type ChromiumOptions,
  type LogLevel,
} from "@remotion/renderer";
import { listAllFormatVersions, validateSpec } from "@studio/formats";
import {
  assetRefs,
  buildTimeline,
  representativeFrames,
  type Issue,
  type RenderInput,
  type RenderOutput,
  type Renderer,
  type RendererFormatSupport,
  type StillOutput,
  type VideoSpec,
} from "@studio/video-spec";
import { checkLayout } from "./check";
import { COMPOSITION_ID_CONST } from "./composition-id";
import { SUPPORTED_FORMATS } from "./remotion/supported";

export { checkLayout } from "./check";
export type { ShortProps } from "./remotion/props";

export const RENDERER_ID = "remotion";
export const RENDERER_VERSION = "0.1.0+remotion.4.0.547";

/** Chromium's OpenGL backends (Remotion's `chromiumOptions.gl`). WebGL, and so the 3D formats, need one that works on the machine. */
export const CHROMIUM_GL_BACKENDS = ["angle", "swangle", "egl", "swiftshader", "vulkan", "angle-egl"] as const satisfies readonly NonNullable<ChromiumOptions["gl"]>[];
export type ChromiumGl = (typeof CHROMIUM_GL_BACKENDS)[number];
export const DEFAULT_CHROMIUM_GL: ChromiumGl = "angle";

/** Reads a backend name (e.g. env STUDIO_CHROMIUM_GL); empty means undefined, an unknown name throws. */
export function parseChromiumGl(value: string | undefined): ChromiumGl | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (!(CHROMIUM_GL_BACKENDS as readonly string[]).includes(v)) throw new Error(`Unknown Chromium GL backend "${v}". Use one of: ${CHROMIUM_GL_BACKENDS.join(", ")}.`);
  return v as ChromiumGl;
}

export type RemotionRendererOptions = {
  /** Render threads. Default: Remotion's default (half the CPU cores). */
  concurrency?: number | null;
  /**
   * Directory of extra shared libraries headless Chrome needs on this machine
   * (prepended to LD_LIBRARY_PATH). Default: env STUDIO_CHROMIUM_LIBS.
   */
  chromiumLibPath?: string;
  /**
   * Chromium's OpenGL backend, used for WebGL (the 3D formats draw with it).
   * Default: env STUDIO_CHROMIUM_GL, else "angle" (the GPU through ANGLE: right
   * for a Linux or Windows PC with a GPU). On a machine without a GPU use
   * "swangle" (SwiftShader, software WebGL through ANGLE): slower, but it works.
   */
  gl?: ChromiumGl;
  /** Use this Chrome / Chrome Headless Shell instead of the one Remotion downloads. */
  browserExecutable?: string | null;
  /** CRF for final renders (default 18) and drafts (default 28). */
  crf?: { final?: number; draft?: number };
  logLevel?: LogLevel;
  /** Entry point of the Remotion project (default: src/remotion/index.ts of this package). */
  entryPoint?: string;
  /** Called while the bundle is built (0..1). */
  onBundleProgress?: (progress: number) => void;
};

const DEFAULT_ENTRY = fileURLToPath(new URL("./remotion/index.ts", import.meta.url));

export function createRemotionRenderer(opts: RemotionRendererOptions = {}): Renderer {
  const libs = opts.chromiumLibPath ?? process.env.STUDIO_CHROMIUM_LIBS;
  if (libs && existsSync(libs) && !(process.env.LD_LIBRARY_PATH ?? "").split(":").includes(libs)) {
    // Child processes (Chrome, the compositor) inherit process.env when spawned.
    process.env.LD_LIBRARY_PATH = [libs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  }
  const logLevel: LogLevel = opts.logLevel ?? "error";
  const gl = opts.gl ?? parseChromiumGl(process.env.STUDIO_CHROMIUM_GL) ?? DEFAULT_CHROMIUM_GL;
  const chromiumOptions: ChromiumOptions = { gl };
  const browserExecutable = opts.browserExecutable ?? null;

  let serveUrl: Promise<string> | null = null;
  let browser: ReturnType<typeof openBrowser> | null = null;

  const getServeUrl = () =>
    (serveUrl ??= bundle({ entryPoint: opts.entryPoint ?? DEFAULT_ENTRY, onProgress: (p) => opts.onBundleProgress?.(p / 100), enableCaching: true }).catch((e) => {
      serveUrl = null;
      throw e;
    }));
  const getBrowser = () =>
    (browser ??= openBrowser("chrome", { browserExecutable, chromiumOptions, logLevel }).catch((e) => {
      browser = null;
      throw e;
    }));

  /** Validates the spec for its format (filling defaults) and checks every asset is provided. */
  const prepare = async (input: RenderInput) => {
    const v = validateSpec(input.spec);
    if (!v.spec) {
      const msg = v.issues
        .filter((i) => i.severity === "error")
        .slice(0, 10)
        .map((i) => `- ${i.message}`)
        .join("\n");
      throw new Error(`Spec is not valid for ${input.spec?.format?.id} v${input.spec?.format?.version}:\n${msg}`);
    }
    const spec = v.spec;
    const unsupported = checkLayout(spec).find((i) => i.code === "renderer.unsupported_format");
    if (unsupported) throw new Error(unsupported.message);
    const missing = assetRefs({ meta: spec.meta, scenes: spec.scenes }).filter((id) => !input.assets[id]);
    if (missing.length) throw new Error(`Missing asset URLs for: ${missing.join(", ")}`);
    const audio = input.audio ?? {};
    const inputProps = { spec, assets: input.assets, audio };
    const [url, puppeteerInstance] = await Promise.all([getServeUrl(), getBrowser()]);
    const composition = await selectComposition({ serveUrl: url, id: COMPOSITION_ID_CONST, inputProps, puppeteerInstance, chromiumOptions, logLevel });
    await mkdir(input.outDir, { recursive: true });
    return { spec, inputProps, url, puppeteerInstance, composition, audio };
  };

  const cancelFrom = (signal?: AbortSignal) => {
    const { cancelSignal, cancel } = makeCancelSignal();
    if (signal) {
      if (signal.aborted) cancel();
      else signal.addEventListener("abort", () => cancel(), { once: true });
    }
    return cancelSignal;
  };

  return {
    id: RENDERER_ID,
    version: RENDERER_VERSION,

    formats(): RendererFormatSupport[] {
      const known = listAllFormatVersions();
      return SUPPORTED_FORMATS.map((f) => ({ id: f.id, versions: f.versions.filter((v) => known.find((k) => k.id === f.id)?.versions.includes(v)) })).filter(
        (f) => f.versions.length > 0,
      );
    },

    check(spec: VideoSpec): Issue[] {
      return checkLayout(spec);
    },

    async stills(input, frames) {
      const { spec, inputProps, url, puppeteerInstance, composition, audio } = await prepare(input);
      const timeline = buildTimeline(spec, { lineDurationsMs: Object.fromEntries(Object.entries(audio).map(([k, a]) => [k, a.durationMs])) });
      const wanted = (frames?.length ? frames : representativeFrames(timeline)).map((f) => Math.max(0, Math.min(composition.durationInFrames - 1, Math.round(f))));
      const cancelSignal = cancelFrom(input.signal);
      const out: StillOutput[] = [];
      for (const frame of [...new Set(wanted)]) {
        if (input.signal?.aborted) throw new Error("Cancelled");
        const file = path.join(input.outDir, `still-${String(frame).padStart(5, "0")}.png`);
        await renderStill({
          serveUrl: url,
          composition,
          inputProps,
          frame,
          output: file,
          imageFormat: "png",
          scale: input.quality === "draft" ? 0.5 : 1,
          puppeteerInstance,
          chromiumOptions,
          cancelSignal,
          logLevel,
          overwrite: true,
        });
        out.push({ frame, file });
      }
      return out;
    },

    async render(input, onProgress) {
      const { inputProps, url, puppeteerInstance, composition } = await prepare(input);
      const draft = input.quality === "draft";
      const file = path.join(input.outDir, draft ? "draft.mp4" : "final.mp4");
      await renderMedia({
        serveUrl: url,
        composition,
        inputProps,
        codec: "h264",
        pixelFormat: "yuv420p",
        crf: draft ? (opts.crf?.draft ?? 28) : (opts.crf?.final ?? 18),
        scale: draft ? 0.5 : 1,
        imageFormat: "jpeg",
        jpegQuality: draft ? 80 : 92,
        outputLocation: file,
        overwrite: true,
        concurrency: opts.concurrency ?? null,
        puppeteerInstance,
        chromiumOptions,
        cancelSignal: cancelFrom(input.signal),
        onProgress: ({ progress }) => onProgress(progress),
        logLevel,
      });
      const [meta, size] = await Promise.all([getVideoMetadata(file, { logLevel }), stat(file)]);
      return {
        file,
        durationSec: meta.durationInSeconds ?? composition.durationInFrames / composition.fps,
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        sizeBytes: size.size,
        hasAudio: meta.audioCodec !== null,
      } satisfies RenderOutput;
    },

    async close() {
      const b = browser;
      browser = null;
      serveUrl = null;
      if (b) await (await b).close({ silent: true }).catch(() => undefined);
    },
  };
}
