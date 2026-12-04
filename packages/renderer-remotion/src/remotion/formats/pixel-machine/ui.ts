// The pixel UI on the 2D canvas over the 3D pass: HUD, title cards, ribbons,
// callout labels, ring wipes, the ×2 sprite, the stamp, sparks and glints.
// Every shape is made of whole pixels, UI motion steps at 12 fps, and every
// position comes from the size's layout (the boxes the text-fit checks use).
// Ported from videos/rsa-engineered/src/ui/draw.ts.

import { random } from "remotion";
import { pixelMachineStyle as pm } from "@studio/formats";
import type { Projected, ScreenBounds } from "./engine";
import { pictureKey, pictureLayout, type PictureImage, type PictureSource } from "./picture";
import { draw3, draw5, drawSlab, drawSlabRuns, makeCanvas, panel, rect, type Ctx } from "./pixels";

const PAL = pm.PALETTE;

type Img = { canvas: HTMLCanvasElement; w: number; h: number };

const POP = [0.82, 1.08, 1.0];

const star = (ctx: Ctx, cx: number, cy: number, S: number, size: number, c: string = PAL.white) => {
  const R = size + 2;
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const d = Math.abs(x) + Math.abs(y);
      if (d <= R && d > 1 && (x + y) % 2 === 0) rect(ctx, cx - S / 2 + x * S, cy - S / 2 + y * S, S, S, d < R - 1 ? PAL.gold[3] : PAL.gold[2]);
    }
  rect(ctx, cx - S / 2, cy - size * S, S, (2 * size + 1) * S, c);
  rect(ctx, cx - size * S, cy - S / 2, (2 * size + 1) * S, S, c);
  if (size >= 2) rect(ctx, cx - S * 1.5, cy - S * 1.5, 3 * S, 3 * S, c);
};

const ICONS: Record<string, string[]> = {
  key: ["  ###   ", " #   #  ", " #   ###", " #   # #", "  ###   "],
  bolt: ["   ##", "  ## ", " ####", "  ## ", " ##  "],
  gear: [" # # ", "#####", "## ##", "#####", " # # "],
  clock: [" ### ", "# # #", "# ###", "#   #", " ### "],
  lock: [" ### ", " # # ", "#####", "## ##", "#####"],
  heart: ["## ##", "#####", "#####", " ### ", "  #  "],
};

const icon = (ctx: Ctx, name: string, x: number, y: number, S: number, c: string) => {
  const rows = ICONS[name] ?? ICONS.bolt!;
  rows.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && rect(ctx, x + i * S, y + j * S, S, S, c)));
  return (rows[0]?.length ?? 5) * S;
};

// ------------------------------------------------------------------ HUD

export function drawHUD(ctx: Ctx, L: pm.Layout, s: pm.VideoSchedule, frame: number, handle: string) {
  const h0 = pm.hudAt(s.hud, frame);
  const S = L.ui;
  const y = L.hud.y;
  const h = 13 * S;
  const px = L.hud.x;
  const pw = L.hud.tagUnits * S;
  if (h0.flash) {
    panel(ctx, px, y, pw, h, S, PAL.red[2], PAL.red[3], PAL.red[1]);
    const t = h0.flash.toUpperCase();
    const tw = pm.measure5(t) * S;
    draw5(ctx, t, px + Math.round((pw - tw) / 2 / S) * S, y + 3 * S, S, PAL.gold[2]);
  } else {
    panel(ctx, px, y, pw, h, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    rect(ctx, px + S, y + S, 3 * S, h - 2 * S, PAL.red[2]);
    rect(ctx, px + 4 * S, y + S, S, h - 2 * S, PAL.cardInk);
    const t = h0.tag.toUpperCase();
    const tw = pm.measure5(t) * S;
    draw5(ctx, t, px + 5 * S + Math.round((pw - 6 * S - tw) / 2 / S) * S, y + 3 * S, S, PAL.maroon);
  }

  // gauge: 12 screws rising
  const gx = px + pw + 4 * S;
  const gw = L.hud.gaugeUnits * S;
  panel(ctx, gx, y - 2 * S, gw, h + 4 * S, S, PAL.ink2, "#2A2548");
  for (let i = 0; i < 12; i++) {
    const sh = 4 + Math.round((i / 11) * 6);
    const sx = gx + 4 * S + i * 6 * S;
    const sy = y + h - S - sh * S;
    const on = i < h0.gauge;
    const body = on ? (i === 11 ? PAL.gold[2] : PAL.chrome[3]) : PAL.gun[2];
    const side = on ? (i === 11 ? PAL.gold[1] : PAL.chrome[1]) : PAL.gun[1];
    rect(ctx, sx, sy, 3 * S, S, body);
    rect(ctx, sx + S, sy + S, S, (sh - 1) * S, body);
    rect(ctx, sx + 2 * S, sy + S, S, (sh - 1) * S, side);
    if (on) for (let k = 2; k < sh; k += 2) rect(ctx, sx, sy + k * S, S, S, side);
  }
  rect(ctx, gx + 2 * S, y + h - S, gw - 4 * S, S, PAL.gold[2]);

  // right block: plate + LCD + icon cap
  const rx = gx + gw + 4 * S;
  const rw = L.hud.x + L.hud.width - rx;
  panel(ctx, rx, y, rw, h, S, PAL.plateLight);
  rect(ctx, rx + S, y + S, 27 * S, h - 2 * S, PAL.gold[2]);
  rect(ctx, rx + 2 * S, y + S, 25 * S, S, PAL.gold[3]);
  const lines = pm.hudPlateLines(s.hud.plate);
  lines.forEach((ln, i) => {
    const w = pm.measure5(ln) * 2;
    const ly = lines.length === 1 ? y + 4 * S : y + (i === 0 ? 2 : 7) * S - 2;
    draw5(ctx, ln, rx + Math.round((28 * S - w) / 2 / 2) * 2, ly, 2, PAL.maroon);
  });
  const lx = rx + 28 * S;
  const lw = 34 * S;
  for (let gy = -2; gy < h / S + 2; gy++)
    for (let gx2 = -2; gx2 < lw / S + 2; gx2++) {
      const inside = gx2 >= 0 && gx2 < lw / S && gy >= 0 && gy < h / S;
      if (!inside && (gx2 + gy) % 2 === 0 && !(gy < 0 && (gx2 < 0 || gx2 >= lw / S))) rect(ctx, lx + gx2 * S, y + gy * S, S, S, "#5FB88A");
    }
  rect(ctx, lx, y + S, lw, h - 2 * S, PAL.cardInk);
  rect(ctx, lx + S, y + 2 * S, lw - 2 * S, h - 4 * S, PAL.mint);
  // odometer roll between values over 6 frames
  const roll = Math.min(1, h0.since / Math.max(1, s.fps * 0.2));
  const val = Math.round(h0.prevCounter + (h0.counter - h0.prevCounter) * roll);
  draw5(ctx, String(val).padStart(5, "0").slice(-5), lx + 3 * S, y + 3 * S, S, PAL.teal);
  const cx = lx + lw;
  const iconW = (ICONS[s.hud.icon]?.[0]?.length ?? 5) * S;
  icon(ctx, s.hud.icon, cx + Math.round((rx + rw - cx - iconW) / 2 / S) * S, y + 4 * S, S, PAL.gold[2]);

  // watermark
  const hd = handle.toUpperCase();
  const ww = pm.measure3(hd) * 3;
  draw3(ctx, hd, L.hud.x + L.hud.width - 2 - ww, y + h + 4 * S, 3, PAL.white);
}

// ------------------------------------------------------------------ cards

const cardCache = new Map<string, Img>();
const cardImage = (title: string, L: pm.Layout): Img => {
  const key = `${L.size}|${title}`;
  const hit = cardCache.get(key);
  if (hit) return hit;
  const S = L.ui;
  const box = pm.cardBox(title, L);
  const { wU, hU } = box;
  const { canvas, ctx } = makeCanvas(wU * S, hU * S);
  panel(ctx, 0, 0, wU * S, hU * S, S, PAL.gold[2]);
  rect(ctx, 2 * S, S, (wU - 4) * S, S, PAL.gold[3]);
  rect(ctx, S, 2 * S, S, (hU - 4) * S, PAL.gold[3]);
  rect(ctx, 2 * S, (hU - 2) * S, (wU - 4) * S, S, PAL.gold[1]);
  rect(ctx, (wU - 2) * S, 2 * S, S, (hU - 4) * S, PAL.gold[1]);
  rect(ctx, 3 * S, 3 * S, (wU - 6) * S, (hU - 6) * S, PAL.cardInk);
  rect(ctx, 4 * S, 4 * S, (wU - 8) * S, (hU - 8) * S, PAL.cream[3]);
  const capW = pm.CARD.capW;
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 4 * S : (wU - 4 - capW) * S;
    rect(ctx, x0 + (side === 0 ? capW * S : -S), 4 * S, S, (hU - 8) * S, PAL.cardInk);
    for (let yy = 0; yy < hU - 8; yy++)
      for (let xx = 0; xx < capW; xx++) rect(ctx, x0 + xx * S, (4 + yy) * S, S, S, Math.floor((xx + yy) / 2) % 2 === 0 ? PAL.gold[2] : PAL.cardInk);
  }
  box.lines.forEach((segs, li) => {
    const x = Math.round((wU - box.lineWidths[li]!) / 2);
    const y = 5 + li * pm.CARD.lineH;
    drawSlabRuns(ctx, segs.map((sg) => ({ text: sg.text, color: sg.red ? PAL.red[2] : PAL.cardInk })), x * S, y * S, L.titleSize, S);
  });
  const img = { canvas, w: wU * S, h: hU * S };
  cardCache.set(key, img);
  return img;
};

const badge = (ctx: Ctx, cx: number, cy: number, n: number, S: number) => {
  const R = 7;
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d <= R) rect(ctx, cx + x * S, cy + y * S, S, S, d > R - 1.2 ? PAL.cardInk : y < -3 && d < R - 2 ? PAL.red[3] : PAL.red[2]);
    }
  draw5(ctx, String(n), cx - 2 * S, cy - 3.5 * S, S, PAL.cream[3]);
};

const ribbonCache = new Map<string, Img>();
const ribbonImage = (text: string, red: boolean, L: pm.Layout): Img => {
  const key = `${L.size}|${red}|${text}`;
  const hit = ribbonCache.get(key);
  if (hit) return hit;
  const S = L.ui;
  const box = pm.ribbonBox(text, L);
  const { canvas, ctx } = makeCanvas(box.width, box.height);
  const up = text.toUpperCase();
  const segs: { t: string; hi: boolean }[] = [];
  up.split("*").forEach((p, i) => p && segs.push({ t: p, hi: i % 2 === 1 }));
  if (red) panel(ctx, 0, 0, box.width, box.height, S, PAL.red[2], PAL.red[3], PAL.red[1]);
  else {
    panel(ctx, 0, 0, box.width, box.height, S, PAL.red[2]);
    rect(ctx, 2 * S, 2 * S, box.width - 4 * S, box.height - 4 * S, PAL.cream[3]);
  }
  let x = 5 * S;
  for (const sg of segs) {
    const color = red ? (sg.hi ? PAL.gold[3] : PAL.cream[3]) : sg.hi ? PAL.red[2] : PAL.cardInk;
    x += draw5(ctx, sg.t, x, 4 * S, S, color) + S;
  }
  const img = { canvas, w: box.width, h: box.height };
  ribbonCache.set(key, img);
  return img;
};

const drawScaled = (ctx: Ctx, img: Img, cx: number, top: number, scale: number) => {
  const w = Math.round(img.w * scale);
  const h = Math.round(img.h * scale);
  ctx.drawImage(img.canvas, Math.round(cx - w / 2), Math.round(top + img.h / 2 - h / 2), w, h);
};

const step12 = (frames: number, fps: number) => Math.floor((frames / fps) * 12);

/** Horizontal centre of a card or ribbon `w` px wide: the frame's centre, or left-aligned where the size says. */
const alignX = (L: pm.Layout, w: number) => (L.card.left !== undefined ? L.card.left + w / 2 : L.width / 2);

function drawCard(ctx: Ctx, L: pm.Layout, fps: number, frame: number, card: pm.Card | null, ribbons: pm.Ribbon[]) {
  const S = L.ui;
  let ribbonTop = L.card.top;
  if (card && frame >= card.at && frame < card.until) {
    const img = cardImage(card.title, L);
    const cx = alignX(L, img.w);
    const k = step12(frame - card.at, fps);
    drawScaled(ctx, img, cx, L.card.top, POP[Math.min(k, POP.length - 1)]!);
    const left = cx - img.w / 2;
    if (card.number !== null) badge(ctx, left + 4, L.card.top + 2, card.number, S);
    if (k >= 1 && k < 6) star(ctx, left + 6, L.card.top - 2, S, k < 4 ? 3 : 2);
    ribbonTop = L.card.top + img.h + L.ribbon.gap;
  }
  const rib = [...ribbons].reverse().find((r) => frame >= r.at && frame < r.until);
  if (rib) {
    const img = ribbonImage(rib.text, rib.red, L);
    const rk = step12(frame - rib.at, fps);
    const drop = [-6, -2, 0][Math.min(rk, 2)]! * S;
    drawScaled(ctx, img, alignX(L, img.w), ribbonTop + drop, rk === 0 ? 0.9 : 1);
  }
}

// ------------------------------------------------------------------ labels

function drawLabels(ctx: Ctx, L: pm.Layout, fps: number, frame: number, labels: pm.LabelCue[], P: Projected, B: ScreenBounds | null) {
  const S = L.labelPx;
  for (const l of labels) {
    if (frame < l.at || frame >= l.until) continue;
    const a = P[l.part];
    if (!a || !a.visible) continue;
    const k = step12(frame - l.at, fps);
    const text = l.text.toUpperCase();
    const chars = Math.min(text.length, Math.floor(((frame - l.at) / fps) * 40) + 1);
    const box = pm.labelBox(text, L);
    const w = box.width;
    const h = box.height;
    const mid = B ? (B.x0 + B.x1) / 2 : L.width / 2;
    const side = l.side ?? (a.x < mid ? "left" : "right");
    // Beside the object, not at the far frame edge: `gap` px out from its screen box, kept inside the frame.
    const near = B ? (side === "left" ? B.x0 - L.labels.gap - w : B.x1 + L.labels.gap) : side === "left" ? L.labels.margin : L.width - L.labels.margin - w;
    const x = Math.round(Math.max(L.labels.margin, Math.min(L.width - L.labels.margin - w, near)) / S) * S;
    const y = Math.max(L.labels.minY, Math.min(L.labels.maxY, Math.round(a.y + l.dy)));
    const ax = Math.round(a.x / S) * S;
    const ay = Math.round(a.y / S) * S;
    const ex = side === "left" ? x + w : x;
    const ey = y + h / 2;
    const hx0 = Math.min(ex, ax);
    const hx1 = Math.max(ex, ax);
    if (k >= 1) {
      rect(ctx, hx0 - S, ey - 2 * S, hx1 - hx0 + 2 * S, 3 * S, PAL.white);
      rect(ctx, ax - S, Math.min(ey, ay) - S, 3 * S, Math.abs(ay - ey) + 3 * S, PAL.white);
      rect(ctx, hx0, ey - S, hx1 - hx0, S, PAL.cardInk);
      rect(ctx, ax, Math.min(ey, ay) - S, S, Math.abs(ay - ey) + S, PAL.cardInk);
      rect(ctx, ax - 2 * S, ay - 2 * S, 5 * S, 5 * S, PAL.cardInk);
      rect(ctx, ax - S, ay - S, 3 * S, 3 * S, PAL.cream[3]);
    }
    const sc = POP[Math.min(k, 2)]!;
    const ww = Math.round((w * sc) / S) * S;
    const hh = Math.round((h * sc) / S) * S;
    const xx = x + Math.round((w - ww) / 2 / S) * S;
    const yy = y + Math.round((h - hh) / 2 / S) * S;
    panel(ctx, xx, yy, ww, hh, S, PAL.cream[3], undefined, PAL.cream[2]);
    const tickX = side === "left" ? xx + S : xx + ww - 3 * S;
    rect(ctx, tickX, yy + S, 2 * S, hh - 2 * S, PAL.tick);
    if (k >= 1) draw5(ctx, text.slice(0, chars), xx + (side === "left" ? 5 : 3) * S, yy + 3 * S, S, PAL.cardInk);
    if (k < 5 && k >= 1) star(ctx, ax, ay, 3, [2, 3, 2, 1][Math.min(k - 1, 3)]!);
  }
}

// ------------------------------------------------------------------ plaques

/** Plaques keep score under a part: a gold head, a mint LCD value, a dark sub line (from the RSA video's chapter 4). */
function drawPlaques(ctx: Ctx, L: pm.Layout, fps: number, frame: number, plaques: pm.PlaqueCue[], P: Projected) {
  const S = L.ui;
  for (const pq of plaques) {
    if (frame < pq.at || frame >= pq.until) continue;
    const a = P[pq.part];
    if (!a || !a.visible) continue;
    const st = [...pq.steps].reverse().find((x) => frame >= x.frame) ?? pq.steps[0]!;
    const box = pm.plaqueBox(pq.head, pq.steps, L);
    const w = box.width;
    const x = Math.round(Math.max(20, Math.min(L.width - 20 - w, a.x - w / 2)) / S) * S;
    const y = Math.round(Math.max(20, Math.min(L.height - 20 - box.height, a.y + pq.dy)) / S) * S;
    const k = step12(frame - pq.at, fps);
    const sc = POP[Math.min(k, 2)]!;
    const head = pq.head.toUpperCase();
    const value = st.value.toUpperCase();
    const sub = st.sub.toUpperCase();
    const fresh = frame - st.frame < Math.round(0.15 * fps) && st !== pq.steps[0];
    ctx.save();
    ctx.translate(x + w / 2, y);
    ctx.scale(sc, sc);
    ctx.translate(-w / 2, 0);
    panel(ctx, 0, 0, w, 12 * S, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    draw5(ctx, head, Math.round((w - pm.measure5(head) * S) / 2 / S) * S, 3 * S, S, PAL.maroon);
    rect(ctx, S, 11 * S, w - 2 * S, 13 * S, PAL.cardInk);
    rect(ctx, 2 * S, 12 * S, w - 4 * S, 11 * S, fresh ? PAL.white : PAL.mint);
    draw5(ctx, value, Math.round((w - pm.measure5(value) * S) / 2 / S) * S, 15 * S, S, PAL.teal);
    if (sub) {
      rect(ctx, S, 24 * S, w - 2 * S, 8 * S, PAL.cardInk);
      draw5(ctx, sub, Math.round((w - pm.measure5(sub) * 3) / 2), 25 * S + 2, 3, PAL.cream[3]);
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ pictures

/** Loaded pictures: each SVG's source (by asset ref) and its pixel art (by pictureKey). */
export type Pictures = { sources: Map<string, PictureSource>; images: Map<string, PictureImage> };

/** One picture plate: a gold head (optional), an ink-framed cream plate with chrome rivets, the SVG's pixel art. */
export function drawPicture(ctx: Ctx, L: pm.Layout, cue: Pick<pm.PictureCue, "svg" | "head" | "side" | "y" | "width">, pics: Pictures, scale = 1) {
  const src = pics.sources.get(cue.svg);
  if (!src) return;
  const box = pictureLayout(cue, L, src.aspect);
  const img = pics.images.get(pictureKey(cue.svg, box.px.w, box.px.h));
  if (!img) return;
  const S = L.ui;
  ctx.save();
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
  ctx.scale(scale, scale);
  ctx.translate(-box.w / 2, -box.h / 2);
  const top = box.headH ? box.headH - S : 0;
  panel(ctx, 0, top, box.w, box.h - top, S, PAL.cream[3], PAL.white, PAL.cream[2]);
  for (const [rx, ry] of [
    [2 * S, top + 2 * S],
    [box.w - 4 * S, top + 2 * S],
    [2 * S, box.h - 4 * S],
    [box.w - 4 * S, box.h - 4 * S],
  ] as const) {
    rect(ctx, rx, ry, 2 * S, 2 * S, PAL.chrome[1]);
    rect(ctx, rx, ry, S, S, PAL.chrome[3]);
  }
  if (cue.head) {
    const head = cue.head.toUpperCase();
    const hw = Math.min(box.w, (pm.measure5(head) + 10) * S);
    const hx = Math.round((box.w - hw) / 2 / S) * S;
    panel(ctx, hx, 0, hw, box.headH, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    draw5(ctx, head, hx + Math.round((hw - pm.measure5(head) * S) / 2 / S) * S, 3 * S, S, PAL.maroon);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img.canvas, box.img.x - box.x, box.img.y - box.y, box.img.w, box.img.h);
  ctx.restore();
}

/** Pictures of the scene: pop in at 12 fps like plaques, gone at `until`. */
function drawPictures(ctx: Ctx, L: pm.Layout, fps: number, frame: number, cues: pm.PictureCue[], pics: Pictures) {
  for (const p of cues) {
    if (frame < p.at || frame >= p.until) continue;
    const k = step12(frame - p.at, fps);
    drawPicture(ctx, L, p, pics, POP[Math.min(k, 2)]!);
  }
}

/** Glint motions: a pixel star on the part's anchor for GLINT_SECONDS, once or every few seconds. */
function glints(ctx: Ctx, fps: number, frame: number, motions: pm.MotionCue[], P: Projected) {
  for (const m of motions) {
    if (m.type !== "glint" || frame < m.start || frame >= m.end) continue;
    const a = P[m.part];
    if (!a || !a.visible) continue;
    const period = m.every ? Math.max(1, Math.round(m.every * fps)) : Infinity;
    const u = Number.isFinite(period) ? (frame - m.start) % period : frame - m.start;
    if (u > pm.GLINT_SECONDS * fps) continue;
    const k = step12(u, fps);
    star(ctx, a.x, a.y, 4, [2, 4, 3, 2, 1, 1][Math.min(k, 5)]!);
  }
}

// ------------------------------------------------------------------ effects

function ringWipe(ctx: Ctx, L: pm.Layout, fps: number, frame: number, wipes: number[]) {
  const reach = Math.hypot(L.width, L.height) * 0.62;
  for (const t0 of wipes) {
    const u = (frame - t0) / (pm.WIPE_SECONDS * fps);
    if (u < 0 || u > 1) continue;
    const S = 3;
    const R = 40 + u * reach;
    const n = Math.ceil((2 * Math.PI * R) / S);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      rect(ctx, Math.round((L.width / 2 + Math.cos(a) * R) / S) * S, Math.round((L.height / 2 + Math.sin(a) * R) / S) * S, S, S, PAL.gold[2]);
      if (i % 2 === 0) rect(ctx, Math.round((L.width / 2 + Math.cos(a) * (R - 9)) / S) * S, Math.round((L.height / 2 + Math.sin(a) * (R - 9)) / S) * S, S, S, PAL.gold[3]);
    }
  }
}

function x2Sprite(ctx: Ctx, L: pm.Layout, fps: number, frame: number, starts: number[]) {
  for (const t0 of starts) {
    const u = (frame - t0) / (pm.X2_SECONDS * fps);
    if (u < 0 || u > 1) continue;
    const S = 6;
    const steps = pm.X2_SECONDS * 12;
    const k = Math.floor(u * steps) / steps;
    const x = Math.round((L.width + 100 - k * (L.width + 300)) / S) * S;
    const y = L.x2Y + Math.round(Math.sin(k * 9) * 4) * S;
    for (let j = 1; j <= 3; j++) rect(ctx, x + 18 * S + j * 6 * S, y + 4 * S, 3 * S, 3 * S, j === 1 ? PAL.gold[3] : PAL.gold[1]);
    panel(ctx, x, y, 18 * S, 11 * S, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    draw5(ctx, "×2", x + 4 * S, y + 2 * S, S, PAL.cardInk);
  }
}

const stampCache = new Map<string, Img>();
function stamp(ctx: Ctx, L: pm.Layout, fps: number, frame: number, st: { at: number; words: [string, string] } | null, P: Projected) {
  if (!st) return;
  const u = frame - st.at;
  if (u < 0 || u > pm.STAMP_SECONDS * fps) return;
  const k = step12(u, fps);
  const scale = [1.7, 1.25, 0.95, 1.0][Math.min(k, 3)]!;
  const S = pm.STAMP_PX;
  const key = st.words.join("|");
  let img = stampCache.get(key);
  if (!img) {
    const words = st.words.map((w) => w.toUpperCase());
    const ws = words.map((w) => pm.slabWidth(w, 16));
    const wU = Math.max(...ws) + 8;
    const hU = 2 * 15 + 6;
    const { canvas, ctx: c2 } = makeCanvas(wU * S, hU * S);
    words.forEach((w, i) => {
      const x = Math.round((wU - ws[i]!) / 2);
      drawSlab(c2, w, (x + 1) * S, (2 + i * 15 + 1) * S, 16, S, PAL.cardInk);
      drawSlab(c2, w, x * S, (2 + i * 15) * S, 16, S, i === 0 ? PAL.gold[2] : PAL.red[3], PAL.red[1]);
    });
    img = { canvas, w: wU * S, h: hU * S };
    stampCache.set(key, img);
  }
  const a = P.object;
  const cy = a && a.visible ? Math.max(L.safe.top + img.h / 2, Math.min(L.safe.bottom - img.h / 2, a.y)) : L.stampY;
  const cx = a && a.visible ? Math.max(img.w / 2 + 20, Math.min(L.width - img.w / 2 - 20, a.x)) : L.width / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.transform(1, -0.08, -0.22, 1, 0, 0);
  ctx.scale(scale, scale);
  ctx.drawImage(img.canvas, -img.w / 2, -img.h / 2);
  ctx.restore();
}

function sparks(ctx: Ctx, fps: number, frame: number, P: Projected, work: number) {
  if (work <= 0.01) return;
  const a = P.spark;
  if (!a || !a.visible) return;
  const S = 3;
  const t = frame / fps;
  for (let i = 0; i < 18; i++) {
    const speed = 0.5 + (i % 4) * 0.5;
    const ph = (t * speed + random(`s${i}`)) % 1;
    const ang = -Math.PI * (0.15 + random(`a${i}`) * 0.9);
    const dist = 40 + ph * (160 + random(`d${i}`) * 220);
    const x = a.x + Math.cos(ang) * dist * 0.9;
    const y = a.y + Math.sin(ang) * dist * 0.5 + ph * ph * 260;
    if (random(`v${i}`) > work) continue;
    const c = ph < 0.3 ? PAL.white : ph < 0.7 ? PAL.spark : PAL.red[3];
    rect(ctx, Math.round(x / S) * S, Math.round(y / S) * S, S * (ph < 0.5 ? 2 : 1), S * (ph < 0.5 ? 2 : 1), c);
  }
}

/** Every UI element for one frame of a video. */
export function drawUI(ctx: Ctx, L: pm.Layout, s: pm.VideoSchedule, frame: number, P: Projected, workshop: number, handle: string, B: ScreenBounds | null = null, pics: Pictures | null = null) {
  ctx.clearRect(0, 0, L.width, L.height);
  ctx.imageSmoothingEnabled = false;
  const sc = pm.sceneAt(s, frame);
  sparks(ctx, s.fps, frame, P, workshop);
  glints(ctx, s.fps, frame, sc.motions, P);
  if (pics) drawPictures(ctx, L, s.fps, frame, sc.pictures, pics);
  drawPlaques(ctx, L, s.fps, frame, sc.plaques, P);
  drawLabels(ctx, L, s.fps, frame, sc.labels, P, B);
  x2Sprite(ctx, L, s.fps, frame, s.x2);
  stamp(ctx, L, s.fps, frame, sc.stamp, P);
  ringWipe(ctx, L, s.fps, frame, s.scenes.map((x) => x.wipe).filter((w): w is number => w !== null));
  if (s.loop && frame >= s.loop.at) drawCard(ctx, L, s.fps, frame, s.loop.card, s.loop.ribbon ? [s.loop.ribbon] : []);
  else drawCard(ctx, L, s.fps, frame, sc.card, sc.ribbons);
  drawHUD(ctx, L, s, frame, handle);
}

/** The label strip of an asset preview: the object's name and the view. */
export function drawPreviewUI(ctx: Ctx, L: pm.Layout, title: string, view: string) {
  ctx.clearRect(0, 0, L.width, L.height);
  ctx.imageSmoothingEnabled = false;
  // Long asset names shrink, then shorten, so the strip always fits the frame.
  const room = L.width - 40;
  const full = `${title} - ${view}`.toUpperCase();
  const S = (pm.measure5(full) + 10) * L.ui <= room ? L.ui : Math.max(2, L.ui - 1);
  let name = title.toUpperCase();
  while (name.length > 4 && (pm.measure5(`${name}... - ${view}`) + 10) * S > room) name = name.slice(0, -1).trimEnd();
  const t = name === title.toUpperCase() ? full : `${name}... - ${view.toUpperCase()}`;
  const w = (pm.measure5(t) + 10) * S;
  panel(ctx, Math.round((L.width - w) / 2), L.hud.y, w, 13 * S, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
  draw5(ctx, t, Math.round((L.width - w) / 2) + 5 * S, L.hud.y + 3 * S, S, PAL.maroon);
}
