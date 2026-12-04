// Pictures: an SVG asset drawn as Pixel Machine pixel art (ADR-0002). The
// SVG is normalised (crisp edges, no stroke under a pixel: @studio/assets'
// normalizeSvg), rasterised by the browser at the style's pixel size (one
// pixel = layout.scale output pixels, the 3D pass's grid), then snapped to the
// palette and outlined in ink (pm.pixelate). The plate around it is drawn by
// the UI pass. Rasterising is async (image decode), so the composition loads
// every picture before its first frame; drawing is synchronous.

import { normalizeSvg } from "@studio/assets";
import { pixelMachineStyle as pm } from "@studio/formats";
import { makeCanvas } from "./pixels";

export type PictureImage = { canvas: HTMLCanvasElement; w: number; h: number };
/** One picture's SVG text and its proportions (width / height). */
export type PictureSource = { text: string; aspect: number };

/** Width / height of an SVG, from its viewBox, else its width and height (1 when it says neither). */
export function svgAspect(svg: string): number {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  const attr = (n: string) => new RegExp(`\\s${n}="([^"]*)"`).exec(root)?.[1];
  const vb = (attr("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) return vb[2]! / vb[3]!;
  const w = parseFloat(attr("width") ?? "");
  const h = parseFloat(attr("height") ?? "");
  return w > 0 && h > 0 ? w / h : 1;
}

/** Plate geometry in UI pixels. */
const FRAME = { pad: 3, head: 12 } as const;

/**
 * Where a picture's plate sits and how big its image is, in output pixels,
 * and the image's size in style pixels. Shared by the loader (which
 * rasterises at that size) and the UI pass (which draws it).
 */
export function pictureLayout(p: Pick<pm.PictureCue, "side" | "y" | "width" | "head">, L: pm.Layout, aspect: number) {
  const S = L.ui;
  const px = L.scale;
  const margin = L.labels.margin;
  const maxW = L.width - 2 * margin;
  let w = Math.min(maxW, Math.round((p.width * L.width) / S) * S);
  const headH = p.head ? FRAME.head * S : 0;
  const pad = FRAME.pad * S;
  const maxImgH = Math.round((L.safe.bottom - L.safe.top) * 0.8);
  let imgW = w - 2 * pad - 2 * S;
  let imgH = imgW / Math.max(0.05, aspect);
  if (imgH > maxImgH) {
    imgH = maxImgH;
    imgW = imgH * aspect;
  }
  // Whole style pixels.
  const pxW = Math.max(4, Math.floor(imgW / px));
  const pxH = Math.max(4, Math.floor(imgH / px));
  imgW = pxW * px;
  imgH = pxH * px;
  w = Math.ceil((imgW + 2 * pad + 2 * S) / S) * S;
  const h = Math.ceil((imgH + 2 * pad + 2 * S + headH) / S) * S;
  let x: number;
  if (p.side === "left") x = L.card.left ?? margin;
  else if (p.side === "right") x = L.width - margin - w;
  else x = (L.width - w) / 2;
  const cy = L.safe.top + p.y * (L.safe.bottom - L.safe.top);
  const y = Math.max(20, Math.min(L.height - 20 - h, cy - h / 2));
  const X = Math.round(x / S) * S;
  const Y = Math.round(y / S) * S;
  return {
    x: X,
    y: Y,
    w,
    h,
    headH,
    img: { x: X + Math.round((w - imgW) / 2 / S) * S, y: Y + headH + pad + S, w: imgW, h: imgH },
    px: { w: pxW, h: pxH },
  };
}

export const pictureKey = (svg: string, w: number, h: number) => `${svg}|${w}x${h}`;

/** Rasterise an SVG at w × h style pixels and turn it into the style's pixel art. */
export async function rasterizeSvg(svg: string, w: number, h: number): Promise<PictureImage> {
  const norm = normalizeSvg(svg, { renderWidth: w, minStrokeWidth: 1.15, crisp: true });
  // Draw at exactly w × h: the root gets that size (the viewBox keeps the drawing's own units).
  const text = norm.svg.replace(/<svg\b([^>]*)>/, (_m, attrs: string) => `<svg${attrs.replace(/\s(width|height|preserveAspectRatio)="[^"]*"/g, "")} width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet">`);
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  try {
    const img = new Image(w, h);
    img.src = url;
    await img.decode();
    const { canvas, ctx } = makeCanvas(w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    pm.pixelate(data.data, w, h);
    ctx.putImageData(data, 0, 0);
    return { canvas, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}
