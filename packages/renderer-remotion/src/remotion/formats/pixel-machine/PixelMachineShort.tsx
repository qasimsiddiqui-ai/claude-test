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
import { drawPreviewUI, drawUI } from "./ui";
import { buildWorld, type World } from "./world";

/** Loads and checks a parts-kit object from its URL, holding the render until it is in. */
export function usePartsObject(url: string | null): { obj: pm.PartsObject | null; handle: number } {
  const [obj, setObj] = useState<pm.PartsObject | null>(null);
  const [handle] = useState(() => delayRender("pixel-machine: load the object"));
  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} for the object ${url}`);
        return r.json();
      })
      .then((json: unknown) => {
        const v = pm.validatePartsObject(json);
        if (!v.ok || !v.object) throw new Error(`The object is not a valid parts-kit object: ${v.issues.filter((i) => i.severity === "error").map((i) => i.message).slice(0, 5).join("; ")}`);
        if (alive) setObj(v.object);
      })
      .catch((e) => cancelRender(e));
    return () => {
      alive = false;
    };
  }, [url]);
  return { obj, handle };
}

const layoutFor = (width: number, height: number) => pm.LAYOUTS[sizeOf(width, height) ?? "9:16"];

export const PixelMachineV1: React.FC<{ spec: pm.PixelMachineSpec; timeline: Timeline }> = ({ spec, timeline }) => {
  const frame = useCurrentFrame();
  const src = useAssetSrc();
  const L = layoutFor(spec.meta.width, spec.meta.height);
  const schedule = useMemo(() => pm.buildSchedule(spec, timeline), [spec, timeline]);
  const { obj, handle } = usePartsObject(src(spec.meta.object));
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
    if (!obj || !glRef.current || !uiRef.current) return;
    try {
      if (!gl.current) {
        const shared = makeShared();
        const world = buildWorld(obj, schedule, shared, { handle: spec.meta.handle });
        gl.current = { world, engine: createEngine(glRef.current, L, shared) };
      }
      const { world, engine } = gl.current;
      const state = world.update(frame, L);
      const projected = engine.draw(world, state, world.anchors(labelParts));
      drawUI(uiRef.current.getContext("2d")!, L, schedule, frame, projected, state.workshop, spec.meta.handle, engine.bounds(world.object.root));
      if (!released.current) {
        released.current = true;
        continueRender(handle);
      }
    } catch (e) {
      cancelRender(e);
    }
  }, [frame, obj, handle, schedule, L, labelParts, spec.meta.handle]);

  useEffect(() => () => gl.current?.engine.dispose(), []);

  return (
    <AbsoluteFill style={{ backgroundColor: pm.PALETTE.void }}>
      <canvas ref={glRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
      <canvas ref={uiRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
    </AbsoluteFill>
  );
};

/** Props of the asset still composition: one parts-kit object alone in the style. Frame 0 assembled, frame 1 exploded. */
export type AssetPreviewProps = { style: { id: string; version: number }; size: "9:16" | "16:9" | "1:1"; objectUrl: string; name?: string };

export const PixelMachineAssetV1: React.FC<AssetPreviewProps> = ({ size, objectUrl, name }) => {
  const frame = useCurrentFrame();
  const L = pm.LAYOUTS[size];
  const { obj, handle } = usePartsObject(objectUrl);
  const glRef = useRef<HTMLCanvasElement>(null);
  const uiRef = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ engine: Engine; world: World } | null>(null);
  const released = useRef(false);

  useLayoutEffect(() => {
    if (!obj || !glRef.current || !uiRef.current) return;
    try {
      if (!gl.current) {
        const shared = makeShared();
        const world = buildWorld(obj, null, shared, { handle: "@", bare: true });
        gl.current = { world, engine: createEngine(glRef.current, L, shared) };
      }
      const { world, engine } = gl.current;
      const exploded = frame >= 1;
      const state = world.preview(exploded ? 1 : 0, L);
      engine.draw(world, state, {});
      drawPreviewUI(uiRef.current.getContext("2d")!, L, name ?? obj.name, exploded ? "EXPLODED" : "ASSEMBLED");
      if (!released.current) {
        released.current = true;
        continueRender(handle);
      }
    } catch (e) {
      cancelRender(e);
    }
  }, [frame, obj, handle, L, name]);

  useEffect(() => () => gl.current?.engine.dispose(), []);

  return (
    <AbsoluteFill style={{ backgroundColor: pm.PALETTE.void }}>
      <canvas ref={glRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
      <canvas ref={uiRef} width={L.width} height={L.height} style={{ position: "absolute", width: L.width, height: L.height }} />
    </AbsoluteFill>
  );
};
