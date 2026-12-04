// Paper v1. Every frame is a function of the spec, its assets, the timeline
// and the schedule (from @studio/formats): the paper, the scene on screen
// (each in a Sequence, so a 3D canvas only exists while its scene does), the
// swooshes, the word-synced captions, the handle and the closing fade.

import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, Sequence, useCurrentFrame } from "remotion";
import { paperStyle as pp } from "@studio/formats";
import type { DataTable } from "@studio/assets";
import { captionPages, sizeOf, type Timeline } from "@studio/video-spec";
import { useAssetSrc } from "../../shared/assets";
import { CameraLayer, Captions, Handle, PaperBackground, Swoosh } from "./chrome";
import { progress, SceneProvider, usePaperFonts, type Loaded, type SceneCtx } from "./kit";
import { EndingBlock, HeadlineBlock, QuoteBlock, TitleBlock } from "./blocks/cards";
import { BarsBlock, LineBlock, ShareBlock, StatBlock } from "./blocks/charts";
import { IllustrationBlock, PhotoBlock } from "./blocks/art";
import { UsMapBlock, WorldBlock } from "./blocks/maps";
import { ObjectsBlock } from "./blocks/objects";
import { TimelineBlock } from "./blocks/timeline";

/** Data tables and SVGs a spec draws, by reference. */
export const assetRefsOf = (spec: pp.PaperSpec) => ({
  tables: [...new Set(spec.scenes.flatMap((s) => ((s.type === "line" || s.type === "bars" || s.type === "share") && s.data.table ? [s.data.table] : [])))],
  svgs: [...new Set(spec.scenes.flatMap((s) => (s.type === "illustration" ? [s.svg] : [])))],
});

/** Fetches the data tables (stored as { columns, rows }) and the SVG texts. */
export async function loadPaperAssets(refs: { tables: string[]; svgs: string[] }, resolve: (ref: string) => string): Promise<Loaded> {
  const tables: Record<string, DataTable> = {};
  const svgs: Record<string, string> = {};
  for (const ref of refs.tables) {
    const r = await fetch(resolve(ref));
    if (!r.ok) throw new Error(`HTTP ${r.status} for the data asset ${ref}`);
    const v = (await r.json()) as DataTable;
    if (!Array.isArray(v.columns) || !Array.isArray(v.rows)) throw new Error(`${ref} is not a data table ({ columns, rows }).`);
    tables[ref.replace(/^asset:/, "")] = v;
  }
  for (const ref of refs.svgs) {
    const r = await fetch(resolve(ref));
    if (!r.ok) throw new Error(`HTTP ${r.status} for the SVG ${ref}`);
    const text = await r.text();
    if (!/<svg[\s>]/.test(text)) throw new Error(`${ref} is not an SVG.`);
    svgs[ref] = text;
  }
  return { tables, svgs };
}

/** Runs `load` once per key, holding the render until it is in; a failure cancels the render. */
export function useLoaded<T>(key: string, load: () => Promise<T>, label: string): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [handle] = useState(() => delayRender(label));
  useEffect(() => {
    let alive = true;
    load()
      .then((v) => {
        if (!alive) return;
        setValue(v);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names everything `load` reads
  }, [key]);
  return value;
}

const BLOCK_3D = new Set(["world", "usmap", "objects"]);

const SceneView: React.FC<{ scene: pp.PaperScene; ctx: SceneCtx; handle: string; fadeOut: boolean }> = ({ scene, ctx, handle, fadeOut }) => {
  const pose = pp.poseAt(ctx.sched.camera, ctx.frame, ctx.fps);
  let body: React.ReactNode;
  switch (scene.type) {
    case "title":
      body = <TitleBlock scene={scene} />;
      break;
    case "headline":
      body = <HeadlineBlock scene={scene} />;
      break;
    case "quote":
      body = <QuoteBlock scene={scene} />;
      break;
    case "stat":
      body = <StatBlock scene={scene} />;
      break;
    case "line":
      body = <LineBlock scene={scene} />;
      break;
    case "bars":
      body = <BarsBlock scene={scene} />;
      break;
    case "share":
      body = <ShareBlock scene={scene} />;
      break;
    case "timeline":
      body = <TimelineBlock scene={scene} />;
      break;
    case "world":
      body = <WorldBlock scene={scene} />;
      break;
    case "usmap":
      body = <UsMapBlock scene={scene} />;
      break;
    case "objects":
      body = <ObjectsBlock scene={scene} />;
      break;
    case "illustration":
      body = <IllustrationBlock scene={scene} />;
      break;
    case "photo":
      body = <PhotoBlock scene={scene} />;
      break;
    case "ending":
      body = <EndingBlock scene={scene} handle={handle} />;
      break;
  }
  // On the same paper, a scene clears in its last few frames before the next one lands.
  const out = fadeOut ? 1 - progress(ctx.frame, ctx.sched.end - 5, ctx.sched.end) : 1;
  return (
    <SceneProvider value={ctx}>
      <AbsoluteFill style={{ opacity: out }}>{BLOCK_3D.has(scene.type) ? body : <CameraLayer pose={pose} L={ctx.L}>{body}</CameraLayer>}</AbsoluteFill>
    </SceneProvider>
  );
};

export const PaperV1: React.FC<{ spec: pp.PaperSpec; timeline: Timeline }> = ({ spec, timeline }) => {
  usePaperFonts();
  const frame = useCurrentFrame();
  const src = useAssetSrc();
  const L = pp.layoutFor(sizeOf(spec.meta.width, spec.meta.height));
  const R = useMemo(() => pp.fitRules(L), [L]);
  const accent = (spec.meta.accent ?? "coral") as pp.AccentName;
  const handle = spec.meta.handle ?? "@SHORTS.STUDIO";
  const refs = useMemo(() => assetRefsOf(spec), [spec]);
  const urls = useMemo(() => ({ tables: refs.tables.map(src), svgs: refs.svgs.map(src) }), [refs]); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = useLoaded(JSON.stringify(urls), () => loadPaperAssets(refs, src), "paper: load data tables and SVGs");
  const schedule = useMemo(() => pp.buildSchedule(spec, timeline, { tables: loaded?.tables }), [spec, timeline, loaded]);
  const pages = useMemo(() => captionPages(timeline, { maxChars: L.captions.maxChars }), [timeline, L]);
  const current = pp.sceneAt(schedule, frame);
  const mode = current?.mode ?? "dark";
  const fps = timeline.fps;
  const swoosh = accent === "gold" ? [pp.PALETTE.goldHot, "#FFFFFF"] : accent === "blue" ? [pp.PALETTE.ice, "#FFFFFF"] : [pp.PALETTE.swoosh, "#FFFFFF"];
  if (!loaded) return <AbsoluteFill style={{ backgroundColor: pp.PALETTE.paper }} />;
  const fade = progress(frame, schedule.fadeOut, schedule.total);
  return (
    <AbsoluteFill style={{ backgroundColor: pp.PALETTE.paper }}>
      <PaperBackground schedule={schedule} frame={frame} L={L} />
      {schedule.scenes.map((s, i) => {
        const scene = spec.scenes[i]!;
        const next = schedule.scenes[i + 1];
        const ctx: SceneCtx = { frame, fps, L, R, accent, mode: s.mode, ink: pp.inks(s.mode), sched: s, loaded, src };
        return (
          <Sequence key={s.id} from={s.start} durationInFrames={Math.max(1, s.end - s.start)} layout="none">
            <SceneView scene={scene} ctx={ctx} handle={handle} fadeOut={Boolean(next && next.mode === s.mode)} />
          </Sequence>
        );
      })}
      {schedule.scenes.map((s) => (s.swoosh !== null ? <Swoosh key={`sw${s.id}`} frame={frame} fps={fps} at={s.swoosh} L={L} colorA={swoosh[0]!} colorB={swoosh[1]!} flip={s.index % 2 === 1} /> : null))}
      <Captions pages={pages} frame={frame} fps={fps} L={L} mode={mode} accent={mode === "dark" ? pp.ACCENTS[accent].hot : pp.ACCENTS[accent].base} />
      {current?.type !== "ending" ? <Handle L={L} text={handle} mode={mode} /> : null}
      {fade > 0 ? <AbsoluteFill style={{ backgroundColor: "#000", opacity: fade }} /> : null}
    </AbsoluteFill>
  );
};
