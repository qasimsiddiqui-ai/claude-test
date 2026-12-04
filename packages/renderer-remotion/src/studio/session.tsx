// One video from the app, opened in Remotion Studio by the worker's `studio`
// command (apps/worker/src/studio). The command writes a small session project
// (src/index.ts, src/Root.tsx, src/media.json, public/) whose Root registers ONE
// composition built here.
//
// The composition's props are only `{ spec }`, described by the format's own
// zod schema, so Studio's props panel shows a form for the script (scenes,
// lines, titles, images, theme). Studio saves an edit by rewriting the
// `defaultProps` in the session's Root.tsx; the command watches that file and
// pushes the spec back to the app. Images and voice clips are fixed for the
// session: files downloaded into the session's public folder (media.json maps
// asset ids and line ids to them).

import React, { useMemo } from "react";
import { AbsoluteFill, staticFile, type CalculateMetadataFunction } from "remotion";
import { z } from "zod";
import { getStyle } from "@studio/formats";
import type { VideoSpec } from "@studio/video-spec";
import { shortMetadata } from "../remotion/compositions";
import type { ShortProps } from "../remotion/props";
import { Short } from "../remotion/Short";
import { BODY } from "../remotion/shared/fonts";

/** Files in the session's public folder: assetId -> file, lineId -> clip file and length. */
export type SessionMedia = {
  assets: Record<string, string>;
  audio: Record<string, { file: string; durationMs: number; words?: { word: string; startMs: number; endMs: number }[] }>;
};

export type SessionProps = { spec: VideoSpec };

/** ShortProps for a spec, with the session's files as Studio URLs. */
export function toShortProps(spec: VideoSpec, media: SessionMedia, resolve: (file: string) => string = staticFile): ShortProps {
  return {
    spec,
    assets: Object.fromEntries(Object.entries(media.assets).map(([id, file]) => [id, resolve(file)])),
    audio: Object.fromEntries(Object.entries(media.audio).map(([id, a]) => [id, { url: resolve(a.file), durationMs: a.durationMs, ...(a.words ? { words: a.words } : {}) }])),
  };
}

type Problem = { path: string; message: string };

function parseSpec(schema: z.ZodType, spec: unknown): { spec: VideoSpec; problems: null } | { spec: null; problems: Problem[] } {
  const r = schema.safeParse(spec);
  if (r.success) return { spec: r.data as VideoSpec, problems: null };
  return { spec: null, problems: r.error.issues.map((i) => ({ path: i.path.map(String).join(".") || "(spec)", message: i.message })) };
}

const Problems: React.FC<{ problems: Problem[] }> = ({ problems }) => (
  <AbsoluteFill style={{ backgroundColor: "#1a1016", color: "#fff", fontFamily: BODY, padding: 80, gap: 24 }}>
    <div style={{ fontSize: 64, fontWeight: 700, color: "#ff8a8a" }}>The script does not match the format</div>
    <div style={{ fontSize: 36, opacity: 0.8 }}>Fix these fields in the props panel on the right:</div>
    {problems.slice(0, 12).map((p, i) => (
      <div key={i} style={{ fontSize: 34 }}>
        <span style={{ fontFamily: "monospace", color: "#ffcc33" }}>{p.path}</span>: {p.message}
      </div>
    ))}
  </AbsoluteFill>
);

/**
 * Component, schema and metadata for the session composition of a video in
 * `formatId` v`version`. Throws for a format these compositions do not know.
 */
export function sessionComposition(formatId: string, version: number, media: SessionMedia) {
  const format = getStyle(formatId, version);
  if (!format) throw new Error(`Unknown format ${formatId} v${version}. Update this checkout (git pull, npm install).`);
  const specSchema = format.schema as z.ZodType;
  const schema = z.object({ spec: specSchema });

  // Renders the spec as the worker would, after the format's schema fills in
  // defaults. While a field is invalid (mid-edit) it lists the problems instead.
  const component: React.FC<SessionProps> = ({ spec }) => {
    const view = useMemo(() => {
      const parsed = parseSpec(specSchema, spec);
      return parsed.spec ? { props: toShortProps(parsed.spec, media), problems: [] } : { props: null, problems: parsed.problems };
    }, [spec]);
    return view.props ? <Short {...view.props} /> : <Problems problems={view.problems} />;
  };

  const calculateMetadata: CalculateMetadataFunction<SessionProps> = ({ props }) => {
    const parsed = parseSpec(specSchema, props.spec);
    if (!parsed.spec) return { durationInFrames: 300, fps: 30, width: 1080, height: 1920 };
    return shortMetadata(toShortProps(parsed.spec, media, (f) => f));
  };

  return { component, schema, calculateMetadata };
}
