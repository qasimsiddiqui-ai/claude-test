// Canvas textures drawn with the bitmap fonts, sampled nearest-neighbour.

import * as THREE from "three";
import { FONT5, draw3, draw5, drawSlab, measure5, slabWidth, slabMask } from "../ui/font";
import { HANDLE } from "../timeline";
import { PAL } from "./materials";

export const canvasTex = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  return { tex: t, ctx, canvas: c };
};

/** LCD: 5 digits, mint background, dark teal digits. Call `set` per frame. */
export const lcdTexture = () => {
  const W = 34;
  const H = 11;
  const lcd = canvasTex(W, H, () => {});
  let last = "";
  const set = (text: string, red = false) => {
    const key = text + red;
    if (key === last) return;
    last = key;
    const ctx = lcd.ctx;
    ctx.fillStyle = red ? PAL.red[3] : PAL.mint;
    ctx.fillRect(0, 0, W, H);
    // ghost 8s
    draw5(ctx, "88888", 3, 2, 1, red ? PAL.red[2] : "#86E6AC");
    draw5(ctx, text.padStart(5, " ").slice(-5), 3, 2, 1, red ? PAL.cardInk : PAL.teal);
    lcd.tex.needsUpdate = true;
  };
  return { tex: lcd.tex, set };
};

/** Combination-dial face: ticks around, a zero mark, and "MOD" text. */
export const dialTexture = () =>
  canvasTex(48, 48, (ctx) => {
    ctx.fillStyle = PAL.cream[3];
    ctx.fillRect(0, 0, 48, 48);
    const ticks = 32;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      const long = i % 4 === 0;
      for (let r = long ? 15 : 18; r <= 21; r++) {
        const x = Math.round(24 + Math.sin(a) * r - 0.5);
        const y = Math.round(24 - Math.cos(a) * r - 0.5);
        ctx.fillStyle = i === 0 ? PAL.red[2] : PAL.cardInk;
        ctx.fillRect(x, y, i === 0 ? 2 : 1, 1);
      }
    }
    draw3(ctx, "MOD", 19, 22, 1, PAL.cardInk);
  });

/** Transparent decal with 5x7 or slab text centred. */
export const textDecal = (
  text: string,
  o: { w: number; h: number; color: string; outline?: string; slab?: number; px?: number },
) =>
  canvasTex(o.w, o.h, (ctx) => {
    if (o.slab) {
      const m = slabMask(text, o.slab);
      const tw = slabWidth(text, o.slab);
      const x = Math.round((o.w - tw) / 2);
      const y = Math.round((o.h - m.base) / 2) - 1;
      drawSlab(ctx, text, x, y, o.slab, 1, o.color, o.outline);
    } else {
      const px = o.px ?? 1;
      const tw = measure5(text) * px;
      const x = Math.round((o.w - tw) / 2);
      const y = Math.round((o.h - 7 * px) / 2);
      if (o.outline)
        for (const [dx, dy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
          [-1, -1],
          [1, 1],
          [-1, 1],
          [1, -1],
        ])
          draw5(ctx, text, x + dx * px, y + dy * px, px, o.outline);
      draw5(ctx, text, x, y, px, o.color);
    }
  });

/** Odometer wheel strip: digits 0-9 around the circumference (u), upright on a wheel whose axis is x. */
export const wheelTexture = () =>
  canvasTex(90, 7, (ctx) => {
    ctx.clearRect(0, 0, 90, 7);
    for (let k = 0; k < 10; k++) {
      const g = FONT5[String(k)];
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 5; c++) {
          if (!g.rows[r][c]) continue;
          ctx.fillStyle = PAL.cardInk;
          // u (canvas x) runs around the wheel: glyph rows; v (canvas y) runs along the axis: glyph columns
          ctx.fillRect(k * 9 + 1 + (6 - r), 1 + c, 1, 1);
        }
    }
  });

const gearPath = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, teeth: number, fill: string, hub: string) => {
  ctx.fillStyle = fill;
  for (let y = -r - 3; y <= r + 3; y++)
    for (let x = -r - 3; x <= r + 3; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      const a = Math.atan2(y + 0.5, x + 0.5);
      const tooth = Math.cos(a * teeth) > 0.2;
      if (d <= r || (tooth && d <= r + 3)) ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  ctx.fillStyle = hub;
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (Math.hypot(x + 0.5, y + 0.5) <= 3.2) ctx.fillRect(cx + x, cy + y, 1, 1);
};

/** The FOLLOW sign plate (no frame: the frame is 3D). */
export const signTexture = () =>
  canvasTex(200, 296, (ctx) => {
    ctx.fillStyle = "#14193F";
    ctx.fillRect(0, 0, 200, 296);
    // inner pin-line
    ctx.fillStyle = PAL.gold[1];
    ctx.fillRect(8, 8, 184, 1);
    ctx.fillRect(8, 287, 184, 1);
    ctx.fillRect(8, 8, 1, 280);
    ctx.fillRect(191, 8, 1, 280);
    const center = (text: string, size: number, y: number, color: string, outline?: string) => {
      const w = slabWidth(text, size);
      drawSlab(ctx, text, Math.round(100 - w / 2) - 2, y, size, 1, color, outline);
    };
    center("FOLLOW", 34, 14, PAL.gold[2], PAL.gold[0]);
    // ribbon
    ctx.fillStyle = PAL.red[1];
    ctx.fillRect(30, 64, 140, 22);
    ctx.fillStyle = PAL.red[2];
    ctx.fillRect(34, 62, 132, 22);
    ctx.fillStyle = PAL.red[0];
    ctx.fillRect(26, 70, 8, 18);
    ctx.fillRect(166, 70, 8, 18);
    const fw = measure5("FOR MORE") * 2;
    draw5(ctx, "FOR MORE", Math.round(100 - fw / 2), 66, 2, PAL.cream[3]);
    center("CONTENT", 26, 92, PAL.cream[3]);
    center("LIKE THIS", 26, 122, PAL.cream[3]);
    // divider with diamond
    ctx.fillStyle = PAL.gold[2];
    ctx.fillRect(50, 160, 100, 1);
    ctx.fillRect(98, 158, 4, 5);
    // cog badge
    const bx = 100;
    const by = 212;
    ctx.fillStyle = PAL.gold[2];
    for (let y = -40; y <= 40; y++)
      for (let x = -40; x <= 40; x++) {
        const d = Math.hypot(x + 0.5, y + 0.5);
        if (d <= 40 && d > 36) ctx.fillRect(bx + x, by + y, 1, 1);
      }
    ctx.fillStyle = "#1E2557";
    for (let y = -36; y <= 36; y++)
      for (let x = -36; x <= 36; x++) if (Math.hypot(x + 0.5, y + 0.5) <= 36) ctx.fillRect(bx + x, by + y, 1, 1);
    gearPath(ctx, bx - 15, by - 14, 10, 8, PAL.chrome[3], PAL.gun[1]);
    gearPath(ctx, bx + 16, by - 12, 9, 8, PAL.blue[3], PAL.gun[1]);
    gearPath(ctx, bx - 13, by + 17, 9, 8, PAL.blue[3], PAL.gun[1]);
    gearPath(ctx, bx + 15, by + 16, 10, 8, PAL.chrome[3], PAL.gun[1]);
    gearPath(ctx, bx, by, 11, 9, PAL.red[3], PAL.gun[1]);
    const hw = measure5(HANDLE);
    draw5(ctx, HANDLE, Math.round(100 - hw / 2), 266, 1, PAL.cream[3]);
  });
