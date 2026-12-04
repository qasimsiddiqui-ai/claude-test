// Pixel Machine v1. One frame = one synchronous draw: the engine renders the
// 3D pass (a third of the output size, upscaled nearest-neighbour), then the
// pixel UI is drawn on top. Everything is a function of the frame number and
// the schedule (from @studio/formats), so frames render in any order.

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame } from "remotion";
import { pixelMachineStyle as pm } from "@studio/formats";
import { sizeOf, type Timeline } from "@studio/video-spec";
import { useAssetSrc } from "../../shared/assets";
import { createEngine, type Engine } from "./engine";
import { makeShared } from "./materials";
import { buildModelObject, parseModel } from "./model3d";
import { pictureKey, pictureLayout, rasterizeSvg, svgAspect, type PictureImage, type PictureSource } from "./picture";
import { drawPicture, drawPreviewUI, drawUI, type Pictures } from "./ui";
import { buildWorld, type World, type WorldOptions } from "./world";

/** A loaded object: its parts (a parts-kit object, or a model's nodes as groups) and, for a model, how to build it. */
export type LoadedObject = { obj: pm.PartsObject; build?: WorldOptions["build"]; kind: "parts" | "model" };

/** Fetches the video's object: a parts-kit object (checked) or a 3D model (restyled by model3d.ts). */
export async function loadObject(url: string, name?: string): Promise<LoadedObject> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} for the object ${url}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (pm.objectFileKind(bytes) === "model") {
    const model = pm.modelObjectFromBytes(bytes, name);
    if (!model) throw new Error("The object is not a valid glTF/GLB model.");
    const gltf = await parseModel(bytes.slice().buffer);
    return { obj: model.object, kind: "model", build: (shared, fades) => buildModelObject(gltf, model, shared, fades) };
  }
  const v = pm.validatePartsObject(new TextDecoder().decode(bytes));
  if (!v.ok || !v.object) throw new Error(`The object is not a valid parts-kit object: ${v.issues.filter((i) => i.severity === "error").map((i) => i.message).slice(0, 5).join("; ")}`);
  return { obj: v.object, kind: "parts" };
}

/** Fetches every picture's SVG and rasterises it at the size each cue draws it. */
export async function loadPictures(cues: Pick<pm.PictureCue, "svg" | "side" | "y" | "width" | "head">[], L: pm.Layout, resolve: (ref: string) => string): Promise<Pictures> {
  const sources = new Map<string, PictureSource>();
  const images = new Map<string, PictureImage>();
  for (const ref of [...new Set(cues.map((c) => c.svg))]) {
    const r = await fetch(resolve(ref));
    if (!r.ok) throw new Error(`HTTP ${r.status} for the picture ${ref}`);
    const text = await r.text();
    if (!/<svg[\s>]/.test(text)) throw new Error(`${ref} is not an SVG (pictures take SVG assets).`);
    sources.set(ref, { text, aspect: svgAspect(text) });
  }
  for (const c of cues) {
    const src = sources.get(c.svg)!;
    const box = pictureLayout(c, L, src.aspect);
    const key = pictureKey(c.svg, box.px.w, box.px.h);
    if (!images.has(key)) images.set(key, await rasterizeSvg(src.text, box.px.w, box.px.h));
  }
  return { sources, images };
}

/** Runs `load` once, holding the render (delayRender) until it is in; a failure cancels the render. */
function useLoaded<T>(key: string | null, load: () => Promise<T>, label: string): { value: T | null; handle: number } {
  const [value, setValue] = useState<T | null>(null);
  const [handle] = useState(() => delayRender(label));
  useEffect(() => {
    if (key === null) return;
    let alive = true;
    load()
      .then((v) => alive && setValue(v))
      .catch((e) => cancelRender(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names everything `load` reads
  }, [key]);
  return { value, handle };
}

const layoutFor = (width: number, height: number) => pm.LAYOUTS[sizeOf(width, height) ?? "9:16"];

export const PixelMachineV1: React.FC<{ spec: pm.PixelMachineSpec; timeline: Timeline }> = ({ spec, timeline }) => {
  const frame = useCurrentFrame();
  const src = useAssetSrc();
  const L = layoutFor(spec.meta.width, spec.meta.height);
  const schedule = useMemo(() => pm.buildSchedule(spec, timeline), [spec, timeline]);
  const cues = useMemo(() => schedule.scenes.flatMap((s) => s.pictures), [schedule]);
  const objectUrl = src(spec.meta.object);
  const pictureUrls = useMemo(() => Object.fromEntries(cues.map((c) => [c.svg, src(c.svg)])), [cues]); // eslint-disable-line react-hooks/exhaustive-deps
  const { value: loaded, handle } = useLoaded(
    `${objectUrl}|${JSON.stringify(pictureUrls)}|${L.size}`,
    async () => {
      const [object, pictures] = await Promise.all([loadObject(objectUrl), loadPictures(cues, L, (ref) => pictureUrls[ref]!)]);
      return { object, pictures };
    },
    "pixel-machine: load the object and pictures",
  );
  const glRef = useRef<HTMLCanvasElement>(null);
  const uiRef = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ engine: Engine; world: World } | null>(null);
  const released = useRef(false);
  // Parts the UI points at: label anchors, plaques and glints.
  const labelParts = useMemo(
    () => [...new Set(schedule.scenes.flatMap((s) => [...s.labels.map((l) => l.part), ...s.plaques.map((p) => p.part), ...s.motions.filter((m) => m.type === "glint").map((m) => m.part)]))],
    [schedule],
  );

  useLayoutEffect(() => {
    if (!loaded || !glRef.current || !uiRef.current) return;
    try {
      if (!gl.current) {
        const shared = makeShared();
        const world = buildWorld(loaded.object.obj, schedule, shared, { handle: spec.meta.handle, build: loaded.object.build });
        gl.current = { world, engine: createEngine(glRef.current, L, shared) };
      }
      const { world, engine } = gl.current;
      const state = world.update(frame, L);
      const projected = engine.draw(world, state, world.anchors(labelParts));
      drawUI(uiRef.current.getContext("2d")!, L, schedule, frame, projected, state.workshop, spec.meta.handle, engine.bounds(world.object.root), loaded.pictures);
      if (!released.current) {
        released.current = true;
        continueRender(handle);
      }
    } catch (e) {
      cancelRender(e);
    }
  }, [frame, loaded, handle, schedule, L, labelParts, spec.meta.handle]);

  useEffect(() => () => gl.current?.engine.dispose(), []);

  return (
    <AbsoluteFill style={{ backgroundColor: pm.PALETTE.void }}>
      <canvas ref={glRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
      <canvas ref={uiRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
    </AbsoluteFill>
  );
};

/**
 * Props of the asset still composition: one asset alone in the style. A
 * parts-kit object or a model: frame 0 assembled, frame 1 exploded. An SVG:
 * frame 0, on its plate as a scene's picture shows it.
 */
export type AssetPreviewProps = { style: { id: string; version: number }; size: "9:16" | "16:9" | "1:1"; objectUrl: string; name?: string; kind?: "parts" | "model" | "svg" };

/** The picture an SVG preview draws: centred, as wide as a scene's default picture allows in the size. */
const previewPicture = (ref: string, name: string | undefined): pm.PictureCue => ({ at: 0, until: 1, svg: ref, head: name ? name.toUpperCase().slice(0, 16) : null, side: "center", y: 0.5, width: 0.8 });

export const PixelMachineAssetV1: React.FC<AssetPreviewProps> = ({ size, objectUrl, name, kind }) => {
  const frame = useCurrentFrame();
  const L = pm.LAYOUTS[size];
  const svg = kind === "svg";
  const { value: loaded, handle } = useLoaded(
    `${kind}|${objectUrl}|${size}`,
    async () =>
      svg
        ? { object: null, pictures: await loadPictures([previewPicture("svg", undefined)], L, () => objectUrl) }
        : { object: await loadObject(objectUrl, name), pictures: null },
    "pixel-machine: load the asset",
  );
  const glRef = useRef<HTMLCanvasElement>(null);
  const uiRef = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ engine: Engine; world: World } | null>(null);
  const released = useRef(false);

  useLayoutEffect(() => {
    if (!loaded || !glRef.current || !uiRef.current) return;
    try {
      const ui = uiRef.current.getContext("2d")!;
      if (loaded.pictures) {
        // An SVG: the void and its vignette from an empty world, then the plate.
        if (!gl.current) {
          const shared = makeShared();
          const empty: pm.PartsObject = { kit: "pixel-machine", name: "picture", parts: [{ id: "empty", kind: "group" }] };
          const world = buildWorld(empty, null, shared, { handle: "@", bare: true });
          gl.current = { world, engine: createEngine(glRef.current, L, shared) };
        }
        gl.current.engine.draw(gl.current.world, gl.current.world.preview(0, L), {});
        drawPreviewUI(ui, L, name ?? "SVG", "PLATE");
        drawPicture(ui, L, previewPicture("svg", undefined), loaded.pictures);
      } else if (loaded.object) {
        if (!gl.current) {
          const shared = makeShared();
          const world = buildWorld(loaded.object.obj, null, shared, { handle: "@", bare: true, build: loaded.object.build });
          gl.current = { world, engine: createEngine(glRef.current, L, shared) };
        }
        const { world, engine } = gl.current;
        const exploded = frame >= 1;
        const state = world.preview(exploded ? 1 : 0, L);
        engine.draw(world, state, {});
        drawPreviewUI(ui, L, name ?? loaded.object.obj.name, exploded ? "EXPLODED" : "ASSEMBLED");
      }
      if (!released.current) {
        released.current = true;
        continueRender(handle);
      }
    } catch (e) {
      cancelRender(e);
    }
  }, [frame, loaded, handle, L, name]);

  useEffect(() => () => gl.current?.engine.dispose(), []);

  return (
    <AbsoluteFill style={{ backgroundColor: pm.PALETTE.void }}>
      <canvas ref={glRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
      <canvas ref={uiRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
    </AbsoluteFill>
  );
};
