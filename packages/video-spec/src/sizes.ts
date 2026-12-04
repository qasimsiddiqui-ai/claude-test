// Sizes: the shape of a video's frame (docs/GLOSSARY.md). Each video picks one;
// each style says which it supports and the length range for each.

export const SIZES = ["9:16", "16:9", "1:1"] as const;
export type Size = (typeof SIZES)[number];

export const SIZE_LABELS: Record<Size, string> = {
  "9:16": "9:16 (Shorts, Reels)",
  "16:9": "16:9 (YouTube)",
  "1:1": "1:1 (square)",
};

/** Frame size a spec of each size renders at. */
export const SIZE_DIMENSIONS: Record<Size, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
};

export const isSize = (v: unknown): v is Size => typeof v === "string" && (SIZES as readonly string[]).includes(v);

/** The size whose aspect ratio matches width × height, or null. */
export function sizeOf(width: number, height: number): Size | null {
  for (const s of SIZES) {
    const d = SIZE_DIMENSIONS[s];
    if (Math.abs(width / height - d.width / d.height) < 0.01) return s;
  }
  return null;
}

/** Narration languages. English only for now; each video records its language. */
export const LANGUAGES = ["en"] as const;
export type Language = (typeof LANGUAGES)[number];
