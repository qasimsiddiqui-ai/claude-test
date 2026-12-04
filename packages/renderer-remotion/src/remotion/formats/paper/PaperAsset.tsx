// preview_asset for Paper: one asset alone, drawn as a scene of the style
// would draw it in the video's size. A data table as a chart (a line for
// years or dates, bars otherwise), an SVG as finished line art, an image in
// its paper frame with its credit. Frame 0 of the asset composition.

import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { paperStyle as pp } from "@studio/formats";
import type { DataTable } from "@studio/assets";
import { buildTimeline, type Size } from "@studio/video-spec";
import { PaperBackground } from "./chrome";
import { SceneProvider, usePaperFonts, type Loaded, type SceneCtx } from "./kit";
import { IllustrationBlock, PhotoBlock } from "./blocks/art";
import { BarsBlock, LineBlock } from "./blocks/charts";
import { useLoaded } from "./PaperShort";

export type PaperAssetProps = { style: { id: string; version: number }; size: Size; objectUrl: string; name?: string; kind?: string; credit?: string };

const REF = "asset:preview";

/** The one-scene spec a preview draws. */
export function previewSpec(kind: string, size: Size, name: string, table: DataTable | null, credit?: string): pp.PaperSpec {
  const lines = [{ id: "p1", text: "A preview of this asset as the style draws it in a scene." }];
  let scene: pp.PaperScene;
  if (kind === "data") {
    const label = table?.columns.find((c) => c.type === "string" || c.type === "date")?.name ?? table?.columns[0]?.name;
    const rows = table?.rows ?? [];
    const li = table?.columns.findIndex((c) => c.name === label) ?? 0;
    const timeLike = rows.length >= 3 && rows.every((r) => pp.xValue(String(r[li] ?? "")) !== null);
    const numbers = (table?.columns ?? []).filter((c, i) => c.type === "number" && i !== li).map((c) => c.name);
    const data = { table: REF, label, columns: numbers.slice(0, timeLike ? 3 : 2) };
    scene = timeLike
      ? { id: "p", type: "line", title: name, unit: `${rows.length} ROWS`, illustrative: true, data, series: data.columns.map((n, i) => ({ name: n, tone: (["accent", "a", "b"] as const)[i]! })), lines }
      : { id: "p", type: "bars", title: name, unit: `${rows.length} ROWS`, illustrative: true, orientation: "horizontal", data, series: data.columns.map((n, i) => ({ name: n, tone: (["accent", "b"] as const)[i]! })), lines };
  } else if (kind === "svg") {
    scene = { id: "p", type: "illustration", svg: REF, caption: name, sub: "LINE ART", lines };
  } else {
    scene = { id: "p", type: "photo", photos: [{ src: REF, credit: credit ?? "Credit: not recorded", label: name }], lines };
  }
  return {
    specVersion: 1,
    format: { id: pp.PAPER_ID, version: pp.PAPER_VERSION },
    meta: { title: name, fps: 24, ...{ "9:16": { width: 1080, height: 1920 }, "16:9": { width: 1920, height: 1080 }, "1:1": { width: 1080, height: 1080 } }[size], timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.25, endHoldSeconds: 3 }, accent: "coral" },
    scenes: [scene],
  };
}

export const PaperAssetV1: React.FC<PaperAssetProps> = ({ size, objectUrl, name, kind = "svg", credit }) => {
  usePaperFonts();
  const loaded = useLoaded(
    `${kind}|${objectUrl}`,
    async (): Promise<Loaded> => {
      if (kind === "image") return { tables: {}, svgs: {} };
      const r = await fetch(objectUrl);
      if (!r.ok) throw new Error(`HTTP ${r.status} for the asset`);
      if (kind === "data") return { tables: { preview: (await r.json()) as DataTable }, svgs: {} };
      return { tables: {}, svgs: { [REF]: await r.text() } };
    },
    "paper: load the asset",
  );
  const title = name ?? (kind === "data" ? "Data table" : kind === "svg" ? "Drawing" : "Photo");
  const spec = useMemo(() => previewSpec(kind, size, title, loaded?.tables.preview ?? null, credit), [kind, size, title, loaded, credit]);
  if (!loaded) return <AbsoluteFill style={{ backgroundColor: pp.PALETTE.paper }} />;
  const timeline = buildTimeline(spec);
  const schedule = pp.buildSchedule(spec, timeline, { tables: loaded.tables });
  const s = schedule.scenes[0]!;
  const frame = s.end - 1;
  const L = pp.LAYOUTS[size];
  const ctx: SceneCtx = { frame, fps: timeline.fps, L, R: pp.fitRules(L), accent: "coral", mode: s.mode, ink: pp.inks(s.mode), sched: s, loaded, src: () => objectUrl };
  const scene = spec.scenes[0]!;
  return (
    <AbsoluteFill style={{ backgroundColor: pp.PALETTE.paper }}>
      <PaperBackground schedule={schedule} frame={frame} L={L} />
      <SceneProvider value={ctx}>
        {scene.type === "line" ? <LineBlock scene={scene} /> : scene.type === "bars" ? <BarsBlock scene={scene} /> : scene.type === "illustration" ? <IllustrationBlock scene={scene} /> : scene.type === "photo" ? <PhotoBlock scene={scene} /> : null}
      </SceneProvider>
    </AbsoluteFill>
  );
};
