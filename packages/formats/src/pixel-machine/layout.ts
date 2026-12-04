// Where everything sits in each size, in output pixels, and how wide each
// piece of text draws. The renderer lays its HUD, cards, ribbons, labels and
// sprites out from these boxes, and the text-fit checks measure with the same
// functions against the same boxes, so a check that passes means the text fits
// on screen. Blocks are laid out per size, not scaled from one layout.

import type { Size } from "@studio/video-spec";
import { measure3, measure5, slabWidth } from "./font";

export type Layout = {
  size: Size;
  width: number;
  height: number;
  /** The 3D pass renders at width/scale × height/scale and is upscaled nearest-neighbour: every 3D pixel is scale × scale. */
  scale: number;
  /** UI pixel (cards, HUD) and label pixel, in output px. */
  ui: number;
  labelPx: number;
  hud: {
    x: number;
    y: number;
    width: number;
    /** Widths of the tag pill and the gauge in UI pixels; the counter block takes the rest. */
    tagUnits: number;
    gaugeUnits: number;
  };
  card: { top: number; maxWidth: number };
  ribbon: { gap: number; maxWidth: number };
  labels: { margin: number; minY: number; maxY: number; maxWidth: number };
  /** Lane of the ×2 sprite. */
  x2Y: number;
  /** Stamp centre when the object is out of view. */
  stampY: number;
  stampMaxWidth: number;
  /** Safe area for key action (output px): the HUD and card sit above `top`, platform UI covers below `bottom`. */
  safe: { top: number; bottom: number; left: number; right: number };
  /** Title card size in the slab face. */
  titleSize: 14;
};

export const LAYOUTS: Record<Size, Layout> = {
  // Shorts / Reels: HUD in the top 15 %, card at 17-25 %, action between 25 % and 85 %,
  // the bottom 12 % left to the platform's buttons and caption.
  "9:16": {
    size: "9:16",
    width: 1080,
    height: 1920,
    scale: 3,
    ui: 4,
    labelPx: 3,
    hud: { x: 28, y: 196, width: 1024, tagUnits: 84, gaugeUnits: 78 },
    card: { top: 318, maxWidth: 1000 },
    ribbon: { gap: 10, maxWidth: 1000 },
    labels: { margin: 36, minY: 560, maxY: 1640, maxWidth: 486 },
    x2Y: 1700,
    stampY: 1100,
    stampMaxWidth: 900,
    safe: { top: 480, bottom: 1690, left: 36, right: 1044 },
    titleSize: 14,
  },
  // YouTube: the HUD runs along the top left, the card is centred under it,
  // labels use the wide side columns.
  "16:9": {
    size: "16:9",
    width: 1920,
    height: 1080,
    scale: 3,
    ui: 4,
    labelPx: 3,
    hud: { x: 48, y: 44, width: 1120, tagUnits: 92, gaugeUnits: 78 },
    card: { top: 132, maxWidth: 1300 },
    ribbon: { gap: 10, maxWidth: 1300 },
    labels: { margin: 64, minY: 300, maxY: 960, maxWidth: 600 },
    x2Y: 978,
    stampY: 600,
    stampMaxWidth: 1200,
    safe: { top: 290, bottom: 1010, left: 64, right: 1856 },
    titleSize: 14,
  },
  // Square: a compact HUD at the top, the card close under it.
  "1:1": {
    size: "1:1",
    width: 1080,
    height: 1080,
    scale: 3,
    ui: 4,
    labelPx: 3,
    hud: { x: 28, y: 36, width: 1024, tagUnits: 84, gaugeUnits: 78 },
    card: { top: 124, maxWidth: 1000 },
    ribbon: { gap: 10, maxWidth: 1000 },
    labels: { margin: 32, minY: 300, maxY: 990, maxWidth: 486 },
    x2Y: 1000,
    stampY: 620,
    stampMaxWidth: 900,
    safe: { top: 280, bottom: 1040, left: 32, right: 1048 },
    titleSize: 14,
  },
};

// ---------------------------------------------------------------------------
// Text boxes: every measure the renderer and the checks share. Units: output px.

/** Title text: "\n" breaks lines, *word* is red. */
export const titleLines = (title: string) =>
  title
    .toUpperCase()
    .split("\n")
    .map((line) => {
      const segs: { text: string; red: boolean }[] = [];
      line.split("*").forEach((p, i) => p && segs.push({ text: p, red: i % 2 === 1 }));
      return segs;
    });

/** Card geometry in UI pixels: padding, hazard caps, frame. */
export const CARD = { padX: 7, capW: 5, frame: 6, lineH: 14, padY: 9 } as const;

export function cardBox(title: string, L: Layout) {
  const lines = titleLines(title);
  const lineWidths = lines.map((segs) => slabWidth(segs.map((s) => s.text).join(""), L.titleSize));
  const textW = Math.max(0, ...lineWidths);
  const wU = textW + 2 * CARD.padX + 2 * CARD.capW + CARD.frame;
  const hU = lines.length * CARD.lineH + CARD.padY;
  return { lines, lineWidths, wU, hU, width: wU * L.ui, height: hU * L.ui };
}

/** A ribbon under the card: one line of 5×7 text. */
export function ribbonBox(text: string, L: Layout) {
  const t = text.toUpperCase().replace(/\*/g, "");
  const wU = measure5(t) + 10;
  return { wU, hU: 13, width: wU * L.ui, height: 13 * L.ui };
}

/** A callout label tag. */
export function labelBox(text: string, L: Layout) {
  const wU = measure5(text.toUpperCase()) + 9;
  return { wU, hU: 13, width: wU * L.labelPx, height: 13 * L.labelPx };
}

/** Room for text in the HUD's tag pill (UI px). */
export const hudTagRoom = (L: Layout) => (L.hud.tagUnits - 6) * L.ui;
export const hudTagWidth = (text: string, L: Layout) => measure5(text.toUpperCase()) * L.ui;
/** The counter plate's label prints in two lines at 2 px per font pixel within 28 UI pixels. */
export const hudPlateRoom = (L: Layout) => 28 * L.ui - 8;
export const hudPlateLines = (plate: string) => {
  const words = plate.toUpperCase().trim().split(/\s+/);
  if (words.length <= 1) return [words[0] ?? ""];
  return [words.slice(0, -1).join(" "), words[words.length - 1]!];
};
export const hudPlateWidth = (plate: string) => Math.max(...hudPlateLines(plate).map((l) => measure5(l) * 2));
/** The watermark under the HUD (3×5 face at 3 px). */
export const watermarkWidth = (handle: string) => measure3(handle.toUpperCase()) * 3;

/** Stamp words (slab 16 at 6 px). */
export const STAMP_PX = 6;
export const stampWidth = (word: string) => (slabWidth(word.toUpperCase(), 16) + 8) * STAMP_PX;

/** The FOLLOW sign texture is 200 px wide; the handle prints at 1 px per font pixel. */
export const SIGN_HANDLE_ROOM = 184;
export const signHandleWidth = (handle: string) => measure5(handle.toUpperCase());
