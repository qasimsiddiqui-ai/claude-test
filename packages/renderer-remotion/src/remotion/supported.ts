/** Style ids and versions the compositions can draw. Plain module: imported by the Node adapter too. */
export const SUPPORTED_FORMATS: { id: string; versions: number[] }[] = [
  { id: "news", versions: [1] },
  { id: "versus", versions: [1] },
  { id: "listicle", versions: [1] },
  { id: "explainer3d", versions: [1] },
  { id: "pixel-machine", versions: [1] },
];

/** Asset kinds the asset-still composition draws, per style and version (preview_asset). */
export const ASSET_PREVIEWS: { id: string; versions: number[]; kinds: string[] }[] = [{ id: "pixel-machine", versions: [1], kinds: ["parts", "model", "svg"] }];

/** The views an asset still shows, by kind: the frame of the asset composition each is drawn at. */
export const ASSET_VIEWS: Record<string, { frame: number; view: string }[]> = {
  parts: [
    { frame: 0, view: "assembled" },
    { frame: 1, view: "exploded" },
  ],
  model: [
    { frame: 0, view: "assembled" },
    { frame: 1, view: "exploded" },
  ],
  svg: [{ frame: 0, view: "plate" }],
};

/** Composition id of the asset still (frame 0 assembled, frame 1 exploded; an SVG on frame 0). */
export const ASSET_COMPOSITION_ID = "AssetPreview";
