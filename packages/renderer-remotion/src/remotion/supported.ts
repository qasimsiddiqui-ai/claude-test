/** Style ids and versions the compositions can draw. Plain module: imported by the Node adapter too. */
export const SUPPORTED_FORMATS: { id: string; versions: number[] }[] = [
  { id: "news", versions: [1] },
  { id: "versus", versions: [1] },
  { id: "listicle", versions: [1] },
  { id: "explainer3d", versions: [1] },
  { id: "pixel-machine", versions: [1] },
];

/** Asset kinds the asset-still composition draws, per style and version (preview_asset). */
export const ASSET_PREVIEWS: { id: string; versions: number[]; kinds: string[] }[] = [{ id: "pixel-machine", versions: [1], kinds: ["parts"] }];

/** Composition id of the asset still (frame 0 assembled, frame 1 exploded). */
export const ASSET_COMPOSITION_ID = "AssetPreview";
