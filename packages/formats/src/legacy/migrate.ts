// Converts a content file from the old shorts-remotion project (content/*.json
// on branch remotion-shorts-test) into a v1 spec. Files with "format": "news"
// become `news` v1; files without a format key are versus files.

import { ASSET_PREFIX, ensureIds, SPEC_VERSION, type VideoSpec } from "@studio/video-spec";

export type MigrateOptions = {
  /**
   * Maps an old image path (relative to public/, e.g. "pakistan-astronaut/flag-pakistan.svg")
   * to an asset reference ("asset:<id>"). Default: "asset:" + the path with every
   * character outside [A-Za-z0-9._~-] replaced by "-".
   */
  imageMap?: (path: string) => string;
  /** "random" (default): new random ids, as the app makes them. "sequential": readable ids like "s3" and "s3l2". */
  ids?: "random" | "sequential";
};

export const defaultImageMap = (path: string) => `${ASSET_PREFIX}${path.replace(/^\/+/, "").replace(/[^A-Za-z0-9._~-]+/g, "-")}`;

type Json = Record<string, unknown>;
const IMAGE_KEYS = new Set(["flag", "logo", "topicFlag", "topicLogo"]);

const mapImages = (v: unknown, map: (p: string) => string, key?: string): unknown => {
  if (typeof v === "string") return key && IMAGE_KEYS.has(key) ? map(v) : v;
  if (Array.isArray(v)) return v.map((x) => mapImages(x, map));
  if (v && typeof v === "object") {
    const o = v as Json;
    const out: Json = {};
    for (const [k, x] of Object.entries(o)) {
      // An image object: { src, label?, treatment?, ... }
      if (k === "src" && typeof x === "string") out[k] = map(x);
      else out[k] = mapImages(x, map, k);
    }
    return out;
  }
  return v;
};

export const isLegacyContent = (json: unknown): boolean =>
  !!json && typeof json === "object" && !("specVersion" in (json as Json)) && Array.isArray((json as Json).scenes) && typeof (json as Json).meta === "object";

export const migrateLegacyContent = (json: unknown, opts: MigrateOptions = {}): VideoSpec => {
  if (!isLegacyContent(json)) throw new Error("Not a shorts-remotion content file (needs meta and scenes, and no specVersion).");
  const c = json as Json;
  const map = opts.imageMap ?? defaultImageMap;
  const old = c.meta as Json;
  const news = c.format === "news";

  const meta: Json = {
    title: old.title,
    fps: old.fps,
    width: old.width,
    height: old.height,
    timing: {
      wordsPerSecond: old.wordsPerSecond,
      minLineSeconds: old.minLineSeconds,
      linePauseSeconds: old.linePauseSeconds,
      endHoldSeconds: old.endHoldSeconds,
    },
  };
  if (news) {
    for (const k of ["topicTag", "topicFlag", "topicLogo", "dateline", "theme"]) if (old[k] !== undefined) meta[k] = mapImages(old[k], map, k);
  } else {
    meta.background = old.background;
    meta.subtitleHighlight = old.subtitleHighlight;
    meta.sides = c.sides;
  }

  const scenes = (c.scenes as Json[]).map((s, si) => {
    const scene = mapImages(s, map) as Json;
    const lines = (s.lines as unknown[]).map((l, li) => {
      const line = typeof l === "string" ? { text: l } : { ...(l as Json) };
      return opts.ids === "sequential" ? { id: `s${si + 1}l${li + 1}`, ...line } : line;
    });
    const out: Json = { ...(opts.ids === "sequential" ? { id: `s${si + 1}` } : {}), ...scene, lines };
    return out;
  });

  const spec = { specVersion: SPEC_VERSION, format: { id: news ? "news" : "versus", version: 1 }, meta, scenes };
  return ensureIds(spec) as VideoSpec;
};
