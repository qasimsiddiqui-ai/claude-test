// stills and render jobs: fetch inputs into the cache, hand the renderer local
// URLs, upload what it writes.

import { stat } from "node:fs/promises";
import path from "node:path";
import type { AssetStillPayload, JobResult, RenderPayload, StillsPayload } from "@studio/contracts";
import type { Renderer, RenderInput, RenderSoundInput } from "@studio/video-spec";
import { probe } from "../ffmpeg";
import { JobError, mapLimit, type JobContext } from "./context";

function requireRenderer(ctx: JobContext, payload: StillsPayload | RenderPayload): Renderer {
  const r = ctx.renderer;
  if (!r) throw new JobError("no renderer loaded on this worker", true);
  if (payload.renderer !== r.id) {
    throw new JobError(`job wants renderer "${payload.renderer}" but this worker has "${r.id}"`, false);
  }
  // spec.format holds the video's style id and version.
  const { id, version } = payload.spec.format;
  const f = r.styles().find((x) => x.id === id);
  if (!f || !f.versions.includes(version)) {
    throw new JobError(`style ${id} v${version} is not supported by renderer ${r.id} ${r.version}`, false);
  }
  const errors = r.check(payload.spec).filter((i) => i.severity === "error");
  for (const i of errors) ctx.log.warn("renderer check", { code: i.code, message: i.message, scene: i.sceneId, line: i.lineId });
  return r;
}

/** Download every asset and clip (cache hits are free) and map them to local URLs. */
async function resolveInputs(
  ctx: JobContext,
  payload: StillsPayload | RenderPayload,
  onProgress: (p: number) => void,
): Promise<Pick<RenderInput, "assets" | "audio">> {
  const files = await ctx.files();
  const assetEntries = Object.entries(payload.assets);
  const audioEntries = Object.entries(payload.audio);
  const total = assetEntries.length + audioEntries.length;
  let done = 0;
  const tick = () => onProgress(total ? ++done / total : 1);
  const started = Date.now();
  const assets = Object.fromEntries(
    await mapLimit(assetEntries, 4, async ([id, url]) => {
      const name = await ctx.cache.get(url, ctx.signal);
      tick();
      return [id, files.urlFor(name)] as const;
    }),
  );
  const audio = Object.fromEntries(
    await mapLimit(audioEntries, 4, async ([lineId, a]) => {
      const name = await ctx.cache.get(a.url, ctx.signal);
      tick();
      return [lineId, { url: files.urlFor(name), durationMs: a.durationMs, ...(a.words ? { words: a.words } : {}) }] as const;
    }),
  );
  ctx.log.info("inputs ready", { assets: assetEntries.length, clips: audioEntries.length, ms: Date.now() - started });
  return { assets, audio };
}

export async function runStills(ctx: JobContext, payload: StillsPayload): Promise<JobResult> {
  const renderer = requireRenderer(ctx, payload);
  ctx.progress(0, "fetching inputs");
  const inputs = await resolveInputs(ctx, payload, (p) => ctx.progress(p * 0.2, "fetching inputs"));
  ctx.progress(0.2, "rendering stills");
  const outDir = path.join(ctx.workDir, "stills");
  const stills = await renderer.stills(
    { spec: payload.spec, ...inputs, outDir, quality: "draft", signal: ctx.signal },
    payload.frames,
  );
  if (stills.length === 0) throw new JobError("renderer produced no stills", true);
  const out: Extract<JobResult, { type: "stills" }>["stills"] = [];
  for (const [i, s] of stills.entries()) {
    ctx.progress(0.7 + (0.3 * i) / stills.length, `uploading stills ${i + 1}/${stills.length}`);
    const assetId = await ctx.upload(s.file, {
      kind: "still",
      contentType: "image/png",
      filename: `${payload.videoId}-frame-${s.frame}.png`,
      frame: s.frame,
      width: payload.spec.meta.width,
      height: payload.spec.meta.height,
      inputHash: payload.inputHash,
    });
    out.push({ frame: s.frame, assetId });
  }
  ctx.progress(1, "stills uploaded");
  return { type: "stills", stills: out, renderer: { id: renderer.id, version: renderer.version } };
}

/** Download the chosen music and effects into the cache; the renderer reads them as local files. */
async function resolveSound(ctx: JobContext, payload: RenderPayload): Promise<RenderSoundInput | undefined> {
  const s = payload.sound;
  if (!s) return undefined;
  const local = async (url: string) => path.join(ctx.cache.dir, await ctx.cache.get(url, ctx.signal));
  const music = s.music ? { source: s.music.source, assetId: s.music.assetId, path: await local(s.music.url), name: s.music.name, library: s.music.library, tempo: s.music.tempo ?? null } : null;
  const effects = await mapLimit(s.effects, 4, async (e) => ({ source: "file" as const, cue: e.cue, assetId: e.assetId, path: await local(e.url), name: e.name, library: e.library }));
  ctx.log.info("sound ready", { music: music?.source ?? "style", effects: effects.length });
  return { music, effects };
}

export async function runRender(ctx: JobContext, payload: RenderPayload): Promise<JobResult> {
  const renderer = requireRenderer(ctx, payload);
  ctx.progress(0, "fetching inputs");
  const inputs = await resolveInputs(ctx, payload, (p) => ctx.progress(p * 0.05, "fetching inputs"));
  const sound = await resolveSound(ctx, payload);
  ctx.progress(0.05, `rendering ${payload.quality}`);
  const started = Date.now();
  const output = await renderer.render(
    { spec: payload.spec, ...inputs, sound, outDir: path.join(ctx.workDir, "render"), quality: payload.quality, signal: ctx.signal },
    (p) => ctx.progress(0.05 + 0.85 * Math.min(1, Math.max(0, p)), `rendering ${payload.quality} ${Math.round(p * 100)}%`),
  );
  ctx.log.info("rendered", { ms: Date.now() - started, file: path.basename(output.file) });

  // Report what is actually in the file, not what the renderer believes it wrote.
  const facts = await probe(output.file, ctx.signal);
  if (!facts.video) throw new JobError("rendered file has no video stream", true);
  const sizeBytes = (await stat(output.file)).size;
  ctx.progress(0.9, "uploading video");
  const assetId = await ctx.upload(output.file, {
    kind: "render",
    contentType: "video/mp4",
    filename: `${payload.videoId}-${payload.quality}.mp4`,
    durationMs: Math.round(facts.durationSec * 1000),
    width: facts.video.width,
    height: facts.video.height,
    inputHash: payload.inputHash,
  });
  ctx.progress(1, "video uploaded");
  return {
    type: "render",
    assetId,
    quality: payload.quality,
    durationSec: Math.round(facts.durationSec * 1000) / 1000,
    width: facts.video.width,
    height: facts.video.height,
    fps: facts.video.fps,
    sizeBytes,
    hasAudio: Boolean(facts.audio),
    renderer: { id: renderer.id, version: renderer.version },
    ...(output.sounds ? { sounds: output.sounds } : {}),
  };
}

/** preview_asset: one asset alone in its style (objects and models assembled and exploded, an SVG on its plate), uploaded as `preview` files. */
export async function runAssetStill(ctx: JobContext, payload: AssetStillPayload): Promise<JobResult> {
  const r = ctx.renderer;
  if (!r || !r.assetStills) throw new JobError("this worker's renderer cannot draw asset stills", true);
  if (payload.renderer !== r.id) throw new JobError(`job wants renderer "${payload.renderer}" but this worker has "${r.id}"`, false);
  const support = r.assetPreviews?.().find((a) => a.id === payload.style.id && a.versions.includes(payload.style.version));
  if (!support || !support.kinds.includes(payload.kind)) throw new JobError(`renderer ${r.id} ${r.version} cannot preview ${payload.kind} assets in ${payload.style.id} v${payload.style.version}`, false);
  ctx.progress(0, "fetching the asset");
  const files = await ctx.files();
  const url = files.urlFor(await ctx.cache.get(payload.url, ctx.signal));
  ctx.progress(0.2, "drawing the asset");
  const stills = await r.assetStills({ style: payload.style, size: payload.size, kind: payload.kind, url, name: payload.name, credit: payload.credit, outDir: path.join(ctx.workDir, "asset"), signal: ctx.signal });
  if (stills.length === 0) throw new JobError("renderer produced no asset stills", true);
  const out: { view: string; assetId: string }[] = [];
  for (const [i, s] of stills.entries()) {
    ctx.progress(0.8 + (0.2 * i) / stills.length, `uploading ${s.view}`);
    const assetId = await ctx.upload(s.file, { kind: "preview", contentType: "image/png", filename: `${payload.assetId}-${s.view}.png`, view: s.view, inputHash: payload.inputHash });
    out.push({ view: s.view, assetId });
  }
  ctx.progress(1, "asset stills uploaded");
  return { type: "asset_still", assetId: payload.assetId, stills: out, renderer: { id: r.id, version: r.version } };
}
