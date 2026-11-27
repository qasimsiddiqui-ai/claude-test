import { ASSET_PREFIX } from "./types";

export const isAssetRef = (v: unknown): v is string => typeof v === "string" && v.startsWith(ASSET_PREFIX) && v.length > ASSET_PREFIX.length;

/** "asset:abc" -> "abc"; anything else -> undefined. */
export const assetIdOf = (ref: unknown): string | undefined => (isAssetRef(ref) ? ref.slice(ASSET_PREFIX.length) : undefined);

export const assetRef = (id: string) => `${ASSET_PREFIX}${id}`;

/** Every asset id referenced anywhere in the value ("asset:<id>" strings, deep scan), unique, in order of appearance. */
export const assetRefs = (value: unknown): string[] => {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      const id = assetIdOf(v);
      if (id) out.add(id);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return [...out];
};

/** Resolve "asset:<id>" through a map of id -> URL; other strings pass through. Undefined when the asset is missing. */
export const resolveAsset = (ref: string, assets: Record<string, string>): string | undefined => {
  const id = assetIdOf(ref);
  return id === undefined ? ref : assets[id];
};
