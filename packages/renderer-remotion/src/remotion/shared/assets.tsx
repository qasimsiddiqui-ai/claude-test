import React, { createContext, useContext } from "react";
import { staticFile } from "remotion";
import { assetIdOf } from "@studio/video-spec";

// "asset:<id>" strings in a spec resolve through the `assets` prop (id -> URL).
// URLs and data: URIs pass through; any other string is a file in the public
// folder (Remotion Studio). A missing asset draws as a transparent pixel; the
// adapter refuses to render when an asset is missing, so this only shows in Studio.

const MISSING = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const AssetsCtx = createContext<Record<string, string>>({});

export const AssetsProvider: React.FC<{ assets: Record<string, string>; children: React.ReactNode }> = ({ assets, children }) => (
  <AssetsCtx.Provider value={assets}>{children}</AssetsCtx.Provider>
);

export const resolveSrc = (ref: string, assets: Record<string, string>): string => {
  const id = assetIdOf(ref);
  if (id !== undefined) return assets[id] ?? MISSING;
  if (/^(https?:|data:|blob:|file:)/.test(ref)) return ref;
  return staticFile(ref);
};

/** Returns a resolver for asset references in the current composition. */
export const useAssetSrc = () => {
  const assets = useContext(AssetsCtx);
  return (ref: string) => resolveSrc(ref, assets);
};
