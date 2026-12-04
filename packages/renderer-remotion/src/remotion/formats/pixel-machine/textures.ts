// Canvas textures drawn with the bitmap faces and sampled nearest-neighbour:
// LCD screens, dial faces, text decals and the FOLLOW sign.

import * as THREE from "three";
import { pixelMachineStyle as pm } from "@studio/formats";
import { draw3, draw5, drawSlab, makeCanvas, rect, type Ctx } from "./pixels";

const PAL = pm.PALETTE;

export const canvasTex = (w: number, h: number, draw: (ctx: Ctx) => void) => {
  const { canvas, ctx } = makeCanvas(w, h);
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  return { tex, ctx, canvas };
};

/** An LCD: `digits` 5×7 cells on mint glass with ghost 8s. Call `set` every frame; it redraws only on change. */
export const lcdTexture = (digits: number) => {
  const W = 6 * digits + 4;
  const H = 11;
  const lcd = canvasTex(W, H, () => {});
  let last = "";
  const set = (text: string, red = false) => {
    const key = `${text}|${red}`;
    if (key === last) return;
    last = key;
    const ctx = lcd.ctx;
    ctx.fillStyle = red ? PAL.red[3] : PAL.mint;
    ctx.fillRect(0, 0, W, H);
    draw5(ctx, "8".repeat(digits), 3, 2, 1, red ? PAL.red[2] : PAL.mintGhost);
    draw5(ctx, text.toUpperCase().padStart(digits, " ").slice(-digits), 3, 2, 1, red ? PAL.cardInk : PAL.teal);
    lcd.tex.needsUpdate = true;
  };
  return { tex: lcd.tex, set, aspect: W / H };
};

/** A dial face: ticks around, a red zero mark and an optional tiny label. */
export const dialTexture = (ticks: number, label: string | undefined, face: string) =>
  canvasTex(48, 48, (ctx) => {
    ctx.fillStyle = face;
    ctx.fillRect(0, 0, 48, 48);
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
    if (label) {
      const t = label.toUpperCase();
      draw3(ctx, t, Math.round(24 - pm.measure3(t) / 2), 22, 1, PAL.cardInk);
    }
  });

/**
 * The digits 0-9 around a counter wheel (from videos/rsa-engineered): u runs
 * around the wheel (glyph rows), v along its axis (glyph columns); ink only,
 * so the wheel's toon ramp shows through.
 */
export const wheelTexture = () =>
  canvasTex(90, 7, (ctx) => {
    ctx.clearRect(0, 0, 90, 7);
    ctx.fillStyle = PAL.cardInk;
    for (let k = 0; k < 10; k++) {
      const g = pm.glyph5(String(k));
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 5; c++) if (g.rows[r]?.[c]) ctx.fillRect(k * 9 + 1 + (6 - r), 1 + c, 1, 1);
    }
  });

/** A transparent decal with slab or 5×7 text; returns the texture and its aspect (w / h) and how tall the letters are within it. */
export const textDecal = (text: string, o: { color: string; outline?: string; font: "slab" | "pixel" }) => {
  const t = text.toUpperCase();
  if (o.font === "slab") {
    const size: pm.SlabSize = 13;
    const w = pm.slabWidth(t, size) + 4;
    const h = pm.slabHeight(size) + 2;
    const d = canvasTex(w, h, (ctx) => drawSlab(ctx, t, 2, 1, size, 1, o.color, o.outline));
    // Cap height of the face is about 0.72 × size; the cell is 1.3 × size.
    return { ...d, aspect: w / h, letterShare: (0.72 * size) / h };
  }
  const w = pm.measure5(t) + 4;
  const h = 11;
  const d = canvasTex(w, h, (ctx) => {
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
        draw5(ctx, t, 2 + dx!, 2 + dy!, 1, o.outline);
    draw5(ctx, t, 2, 2, 1, o.color);
  });
  return { ...d, aspect: w / h, letterShare: 7 / h };
};

const gearPath = (ctx: Ctx, cx: number, cy: number, r: number, teeth: number, fill: string, hub: string) => {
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

/** The FOLLOW sign plate (the riveted gold frame is 3D) with the workspace handle. */
export const signTexture = (handle: string) =>
  canvasTex(200, 296, (ctx) => {
    rect(ctx, 0, 0, 200, 296, PAL.plate);
    rect(ctx, 8, 8, 184, 1, PAL.gold[1]);
    rect(ctx, 8, 287, 184, 1, PAL.gold[1]);
    rect(ctx, 8, 8, 1, 280, PAL.gold[1]);
    rect(ctx, 191, 8, 1, 280, PAL.gold[1]);
    const center = (text: string, size: pm.SlabSize, y: number, color: string, outline?: string) => {
      const w = pm.slabWidth(text, size);
      drawSlab(ctx, text, Math.round(100 - w / 2), y, size, 1, color, outline);
    };
    center("FOLLOW", 34, 12, PAL.gold[2], PAL.gold[0]);
    rect(ctx, 30, 64, 140, 22, PAL.red[1]);
    rect(ctx, 34, 62, 132, 22, PAL.red[2]);
    rect(ctx, 26, 70, 8, 18, PAL.red[0]);
    rect(ctx, 166, 70, 8, 18, PAL.red[0]);
    const fw = pm.measure5("FOR MORE") * 2;
    draw5(ctx, "FOR MORE", Math.round(100 - fw / 2), 66, 2, PAL.cream[3]);
    center("CONTENT", 26, 90, PAL.cream[3]);
    center("LIKE THIS", 26, 120, PAL.cream[3]);
    rect(ctx, 50, 160, 100, 1, PAL.gold[2]);
    rect(ctx, 98, 158, 4, 5, PAL.gold[2]);
    const bx = 100;
    const by = 212;
    ctx.fillStyle = PAL.gold[2];
    for (let y = -40; y <= 40; y++)
      for (let x = -40; x <= 40; x++) {
        const d = Math.hypot(x + 0.5, y + 0.5);
        if (d <= 40 && d > 36) ctx.fillRect(bx + x, by + y, 1, 1);
      }
    ctx.fillStyle = PAL.plateLight;
    for (let y = -36; y <= 36; y++) for (let x = -36; x <= 36; x++) if (Math.hypot(x + 0.5, y + 0.5) <= 36) ctx.fillRect(bx + x, by + y, 1, 1);
    gearPath(ctx, bx - 15, by - 14, 10, 8, PAL.chrome[3], PAL.gun[1]);
    gearPath(ctx, bx + 16, by - 12, 9, 8, PAL.blue[3], PAL.gun[1]);
    gearPath(ctx, bx - 13, by + 17, 9, 8, PAL.blue[3], PAL.gun[1]);
    gearPath(ctx, bx + 15, by + 16, 10, 8, PAL.chrome[3], PAL.gun[1]);
    gearPath(ctx, bx, by, 11, 9, PAL.red[3], PAL.gun[1]);
    const h = handle.toUpperCase();
    draw5(ctx, h, Math.round(100 - pm.measure5(h) / 2), 266, 1, PAL.cream[3]);
  });
