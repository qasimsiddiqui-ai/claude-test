// Renderer adapter: implements the Renderer interface of @studio/video-spec with
// Remotion. Node only. The bundle is built once (lazily) and one headless
// browser is reused for every render until close().

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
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
import { listAllStyleVersions, pixelMachineStyle as pm, validateSpec } from "@studio/styles";
import {
  assetIdOf,
  assetRefs,
  buildTimeline,
  clipTimelineOptions,
  type AssetStillOutput,
  type RendererAssetSupport,
  representativeFrames,
  type Issue,
  type RenderInput,
  type RenderOutput,
  type RenderSoundInput,
  type Renderer,
  type SoundsUsed,
  type RendererStyleSupport,
  type StillOutput,
  type VideoSpec,
} from "@studio/video-spec";
import { checkLayout } from "./check";
import { encodingCap, RENDER_MAX_BYTES } from "./limits";
import { COMPOSITION_ID_CONST } from "./composition-id";
import { ASSET_COMPOSITION_ID, ASSET_PREVIEWS, ASSET_VIEWS, SUPPORTED_STYLES } from "./remotion/supported";
import { encodeWav, generatesSoundtrack, mixNarration, mixPaper, mixSoundtrack, narratedSoundtrack, SAMPLE_RATE, type ChosenSound, type Stereo } from "./sound";
import type { DataTable } from "@studio/assets";

export { checkLayout } from "./check";
export { encodingCap, RENDER_MAX_BYTES } from "./limits";
export { soundtrackFor, mixSoundtrack, mixNarration, mixPaper, chiptune, encodeWav } from "./sound";
export type { ShortProps } from "./remotion/props";

export const RENDERER_ID = "remotion";
export const RENDERER_VERSION = "0.1.0+remotion.4.0.547";

/** Chromium's OpenGL backends (Remotion's `chromiumOptions.gl`). WebGL, and so every style's 3D scenes, need one that works on the machine. */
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
   * Chromium's OpenGL backend, used for WebGL (Pixel Machine and Paper's 3D scenes draw with it).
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
  /** ffmpeg for mixing generated soundtracks into renders. Default: env FFMPEG_PATH, else "ffmpeg" on PATH. */
  ffmpegPath?: string;
  /** Largest file a render may be (default RENDER_MAX_BYTES): the app takes uploads up to 95 MiB. */
  maxFileBytes?: number;
};

/** Runs ffmpeg; rejects with the tail of its log. */
function runFfmpeg(bin: string, args: string[], signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["-hide_banner", "-nostdin", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-20_000)));
    const onAbort = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (e) => reject(new Error(`${bin}: ${e.message}`)));
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (code === 0) resolve();
      else reject(new Error(`${bin} exited with ${code}: ${err.trim().split("\n").slice(-4).join(" | ")}`));
    });
  });
}

/** Decodes an audio file (any format ffmpeg reads) to float stereo at the soundtrack's sample rate. */
export function decodeAudio(bin: string, file: string, signal?: AbortSignal): Promise<Stereo> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["-hide_banner", "-nostdin", "-i", file, "-vn", "-f", "f32le", "-acodec", "pcm_f32le", "-ac", "2", "-ar", String(SAMPLE_RATE), "pipe:1"], { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-8000)));
    const onAbort = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (e) => reject(new Error(`${bin}: ${e.message}`)));
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (code !== 0) return reject(new Error(`Could not decode ${path.basename(file)}: ${err.trim().split("\n").slice(-3).join(" | ")}`));
      const buf = Buffer.concat(chunks);
      const n = Math.floor(buf.byteLength / 8);
      const f = new Float32Array(buf.buffer, buf.byteOffset, n * 2);
      const left = new Float32Array(n);
      const right = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        left[i] = f[2 * i]!;
        right[i] = f[2 * i + 1]!;
      }
      resolve({ left, right, sampleRate: SAMPLE_RATE });
    });
  });
}

/** The chosen sound, decoded (files) or read (recipes). */
async function decodeChosen(bin: string, sound: RenderSoundInput | undefined, signal?: AbortSignal): Promise<ChosenSound | null> {
  if (!sound) return null;
  const m = sound.music;
  let music: ChosenSound["music"] = null;
  if (m?.source === "file") music = { source: "file", audio: await decodeAudio(bin, m.path, signal), tempo: m.tempo, assetId: m.assetId, name: m.name, library: m.library };
  else if (m?.source === "recipe") music = { source: "recipe", recipe: JSON.parse(await readFile(m.path, "utf8")), assetId: m.assetId, name: m.name, library: m.library };
  const effects: ChosenSound["effects"] = [];
  for (const e of sound.effects) effects.push({ cue: e.cue, audio: await decodeAudio(bin, e.path, signal), assetId: e.assetId, name: e.name });
  return { music, effects };
}

/** Loads the object a Pixel Machine spec uses (a parts-kit object or a model) and checks every part the scenes name. */
async function checkObjects(spec: VideoSpec, assets: Record<string, string>) {
  if (spec.format.id !== "pixel-machine") return;
  const ref = (spec.meta as { object?: string }).object;
  const id = assetIdOf(ref);
  const url = id ? assets[id] : undefined;
  if (!url) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load the object asset:${id} (HTTP ${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let object: pm.PartsObject;
  if (pm.objectFileKind(bytes) === "model") {
    const model = pm.modelObjectFromBytes(bytes);
    if (!model) throw new Error(`asset:${id} is not a valid glTF/GLB model.`);
    object = model.object;
  } else {
    const v = pm.validatePartsObject(new TextDecoder().decode(bytes));
    if (!v.object) throw new Error(`asset:${id} is not a valid parts-kit object: ${v.issues.map((i) => i.message).slice(0, 5).join("; ")}`);
    object = v.object;
  }
  const errors = pm.checkObjectRefs(spec as pm.PixelMachineSpec, object).filter((i) => i.severity === "error");
  if (errors.length) throw new Error(`The script and its object disagree:\n${errors.slice(0, 10).map((i) => `- ${i.message}`).join("\n")}`);
}

/** The data tables a Paper spec's charts read (its effect cues tick on their rows). */
async function paperTables(spec: VideoSpec, assets: Record<string, string>): Promise<Record<string, DataTable>> {
  const out: Record<string, DataTable> = {};
  if (!narratedSoundtrack(spec)) return out;
  for (const s of spec.scenes as { data?: { table?: string } }[]) {
    const id = assetIdOf(s.data?.table);
    const url = id ? assets[id] : undefined;
    if (!id || !url || out[id]) continue;
    const res = await fetch(url);
    if (res.ok) out[id] = (await res.json()) as DataTable;
  }
  return out;
}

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

  /** Validates the spec for its style (filling defaults) and checks every asset is provided. */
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
    const unsupported = checkLayout(spec).find((i) => i.code === "renderer.unsupported_style");
    if (unsupported) throw new Error(unsupported.message);
    const missing = assetRefs({ meta: spec.meta, scenes: spec.scenes }).filter((id) => !input.assets[id]);
    if (missing.length) throw new Error(`Missing asset URLs for: ${missing.join(", ")}`);
    await checkObjects(spec, input.assets);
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

    styles(): RendererStyleSupport[] {
      const known = listAllStyleVersions();
      return SUPPORTED_STYLES.map((f) => ({ id: f.id, versions: f.versions.filter((v) => known.find((k) => k.id === f.id)?.versions.includes(v)) })).filter(
        (f) => f.versions.length > 0,
      );
    },

    check(spec: VideoSpec): Issue[] {
      return checkLayout(spec);
    },

    assetPreviews(): RendererAssetSupport[] {
      const known = listAllStyleVersions();
      return ASSET_PREVIEWS.map((a) => ({ ...a, versions: a.versions.filter((v) => known.find((k) => k.id === a.id)?.versions.includes(v)) })).filter((a) => a.versions.length > 0);
    },

    async assetStills(input): Promise<AssetStillOutput[]> {
      const support = ASSET_PREVIEWS.find((a) => a.id === input.style.id && a.versions.includes(input.style.version));
      if (!support || !support.kinds.includes(input.kind)) throw new Error(`The Remotion renderer cannot preview ${input.kind} assets in ${input.style.id} v${input.style.version}.`);
      const inputProps = { style: input.style, size: input.size, objectUrl: input.url, name: input.name, kind: input.kind, credit: input.credit };
      const [serve, puppeteerInstance] = await Promise.all([getServeUrl(), getBrowser()]);
      const composition = await selectComposition({ serveUrl: serve, id: ASSET_COMPOSITION_ID, inputProps, puppeteerInstance, chromiumOptions, logLevel });
      await mkdir(input.outDir, { recursive: true });
      const cancelSignal = cancelFrom(input.signal);
      const out: AssetStillOutput[] = [];
      for (const { frame, view } of ASSET_VIEWS[input.kind] ?? ASSET_VIEWS.parts!) {
        if (input.signal?.aborted) throw new Error("Cancelled");
        const file = path.join(input.outDir, `asset-${view}.png`);
        await renderStill({ serveUrl: serve, composition, inputProps, frame, output: file, imageFormat: "png", scale: 0.5, puppeteerInstance, chromiumOptions, cancelSignal, logLevel, overwrite: true });
        out.push({ view, file });
      }
      return out;
    },

    async stills(input, frames) {
      const { spec, inputProps, url, puppeteerInstance, composition, audio } = await prepare(input);
      const timeline = buildTimeline(spec, clipTimelineOptions(audio));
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
      const { spec, inputProps, url, puppeteerInstance, composition, audio } = await prepare(input);
      const draft = input.quality === "draft";
      const file = path.join(input.outDir, draft ? "draft.mp4" : "final.mp4");
      const ffmpeg = opts.ffmpegPath || process.env.FFMPEG_PATH?.trim() || "ffmpeg";
      const narrated = Object.keys(audio).length > 0;
      // A style without narration gets its soundtrack mixed in after the picture renders: the chosen
      // music and effects, else generated from the recipe. Paper mixes the rendered voice with its bed
      // and effects (chosen files win). Another narrated style with chosen music gets it ducked under the voice.
      const generate = !narrated && generatesSoundtrack(spec);
      const paper = narratedSoundtrack(spec);
      const duck = !paper && narrated && input.sound?.music?.source === "file";
      const remix = generate || duck || paper;
      const pictureFile = remix ? path.join(input.outDir, draft ? "draft-picture.mp4" : "final-picture.mp4") : file;
      await renderMedia({
        serveUrl: url,
        composition,
        inputProps,
        codec: "h264",
        pixelFormat: "yuv420p",
        crf: draft ? (opts.crf?.draft ?? 28) : (opts.crf?.final ?? 18),
        // Keep long videos under the app's upload limit (one request per file).
        ...encodingCap(composition.durationInFrames / composition.fps, opts.maxFileBytes ?? RENDER_MAX_BYTES),
        scale: draft ? 0.5 : 1,
        imageFormat: "jpeg",
        jpegQuality: draft ? 80 : 92,
        outputLocation: pictureFile,
        overwrite: true,
        concurrency: opts.concurrency ?? null,
        puppeteerInstance,
        chromiumOptions,
        cancelSignal: cancelFrom(input.signal),
        onProgress: ({ progress }) => onProgress(remix ? progress * 0.95 : progress),
        logLevel,
      });
      let sounds: SoundsUsed | undefined;
      if (remix) {
        let wavBytes: Uint8Array;
        if (generate) {
          const chosen = await decodeChosen(ffmpeg, input.sound, input.signal);
          const mixed = mixSoundtrack(spec, { lineDurationsMs: {} }, chosen)!;
          wavBytes = encodeWav(mixed.track);
          sounds = mixed.used;
        } else if (paper) {
          const chosen = await decodeChosen(ffmpeg, input.sound, input.signal);
          const voice = narrated ? await decodeAudio(ffmpeg, pictureFile, input.signal) : null;
          const mixed = mixPaper(spec, clipTimelineOptions(audio), voice, chosen, { tables: await paperTables(spec, input.assets) });
          wavBytes = encodeWav(mixed.track);
          sounds = mixed.used;
        } else {
          const m = input.sound!.music!;
          const voice = await decodeAudio(ffmpeg, pictureFile, input.signal);
          const music = await decodeAudio(ffmpeg, m.path, input.signal);
          const mixed = mixNarration(voice, music, { tempo: m.tempo });
          wavBytes = encodeWav(mixed.track);
          sounds = { music: { source: "file", assetId: m.assetId, name: m.name, library: m.library }, effects: [], loudnessLufs: mixed.loudnessLufs, ducked: mixed.ducked };
        }
        const wav = path.join(input.outDir, "soundtrack.wav");
        await writeFile(wav, wavBytes);
        const tmp = `${file}.mixing.mp4`;
        // The mix is already at its loudness (normalised in mixSoundtrack / mixNarration): encode it as it is.
        await runFfmpeg(
          ffmpeg,
          ["-i", pictureFile, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-ar", "48000", "-c:a", "aac", "-b:a", draft ? "128k" : "192k", "-shortest", "-movflags", "+faststart", tmp],
          input.signal,
        );
        await rename(tmp, file);
        onProgress(1);
      }
      const [meta, size] = await Promise.all([getVideoMetadata(file, { logLevel }), stat(file)]);
      return {
        file,
        durationSec: meta.durationInSeconds ?? composition.durationInFrames / composition.fps,
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        sizeBytes: size.size,
        hasAudio: meta.audioCodec !== null,
        sounds,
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
