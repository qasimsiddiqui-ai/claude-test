// Pixel-art UI drawn on a 1080x1920 2D canvas: HUD, title cards, ribbons,
// callout labels, ring wipes, the x2 sprite, the REAL KEY stamp and the
// chapter-4 plaques. Every shape is made of whole "pixels" (blocks of S px),
// and UI animation steps at 12 fps.

import { PAL } from "../three/materials";
import type { Projected } from "../three/engine";
import { draw3, draw5, drawSlab, measure3, measure5, slabMask, slabWidth } from "./font";
import {
  CARDS,
  HANDLE,
  X2_TIMES,
  hudFlashAt,
  KEY_STEPS,
  LABELS,
  RING_WIPES,
  STAMP_T,
  digitsForBits,
  gaugeLit,
  keyIndexAt,
  keyLabel,
  type Card,
} from "../timeline";
import { random } from "remotion";
import { N as N_, P as P_, Q as Q_ } from "../rsa";

const W = 1080;
const H = 1920;
type Ctx = CanvasRenderingContext2D;

const step12 = (dt: number) => Math.floor(dt * 12); // UI frame index at 12 fps

const rect = (ctx: Ctx, x: number, y: number, w: number, h: number, c: string) => {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

/** A bordered pixel panel: ink outline, fill, 1-block top highlight and bottom shade. */
const panel = (ctx: Ctx, x: number, y: number, w: number, h: number, S: number, fill: string, hi?: string, lo?: string, ink = PAL.cardInk) => {
  rect(ctx, x + S, y, w - 2 * S, h, ink);
  rect(ctx, x, y + S, w, h - 2 * S, ink);
  rect(ctx, x + S, y + S, w - 2 * S, h - 2 * S, fill);
  if (hi) rect(ctx, x + 2 * S, y + S, w - 4 * S, S, hi);
  if (lo) rect(ctx, x + 2 * S, y + h - 2 * S, w - 4 * S, S, lo);
};

const star = (ctx: Ctx, cx: number, cy: number, S: number, size: number, c = PAL.white) => {
  // dithered glow halo
  const R = size + 2;
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const d = Math.abs(x) + Math.abs(y);
      if (d <= R && d > 1 && (x + y) % 2 === 0) rect(ctx, cx - S / 2 + x * S, cy - S / 2 + y * S, S, S, d < R - 1 ? PAL.gold[3] : PAL.gold[2]);
    }
  rect(ctx, cx - S / 2, cy - size * S, S, (2 * size + 1) * S, c);
  rect(ctx, cx - size * S, cy - S / 2, (2 * size + 1) * S, S, c);
  if (size >= 2) {
    rect(ctx, cx - S * 1.5, cy - S * 1.5, 3 * S, 3 * S, c);
  }
};

// ------------------------------------------------------------------ HUD

const HUD_Y = 196;
const S4 = 4;

const keyIcon = (ctx: Ctx, x: number, y: number, S: number, c: string) => {
  const rows = ["  ###   ", " #   #  ", " #   ###", " #   # #", "  ###   "];
  rows.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && rect(ctx, x + i * S, y + j * S, S, S, c)));
};

const drawHUD = (ctx: Ctx, t: number) => {
  const ki = keyIndexAt(t);
  const st = KEY_STEPS[ki];
  const flashText = hudFlashAt(t);
  const S = S4;
  const y = HUD_Y;
  const h = 13 * S;

  // speed-tag pill
  const px = 28;
  const pw = 84 * S;
  if (flashText) {
    panel(ctx, px, y, pw, h, S, PAL.red[2], PAL.red[3], PAL.red[1]);
    const tw = measure5(flashText) * S;
    draw5(ctx, flashText, px + Math.round((pw - tw) / 2 / S) * S, y + 3 * S, S, PAL.gold[2]);
  } else {
    panel(ctx, px, y, pw, h, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    rect(ctx, px + S, y + S, 3 * S, h - 2 * S, PAL.red[2]);
    rect(ctx, px + 4 * S, y + S, S, h - 2 * S, PAL.cardInk);
    const label = keyLabel(st.bits);
    const tw = measure5(label) * S;
    draw5(ctx, label, px + 5 * S + Math.round((pw - 6 * S - tw) / 2 / S) * S, y + 3 * S, S, "#5A1414");
  }

  // gauge: 12 screws, rising
  const gx = px + pw + 4 * S;
  const gw = 78 * S;
  panel(ctx, gx, y - 2 * S, gw, h + 4 * S, S, PAL.ink2, "#2A2548");
  const lit = gaugeLit(st.bits);
  for (let i = 0; i < 12; i++) {
    const sh = 4 + Math.round((i / 11) * 6);
    const sx = gx + 4 * S + i * 6 * S;
    const sy = y + h - S - sh * S;
    const on = i < lit;
    const body = on ? (i === 11 ? PAL.gold[2] : PAL.chrome[3]) : PAL.gun[2];
    const side = on ? (i === 11 ? PAL.gold[1] : PAL.chrome[1]) : PAL.gun[1];
    rect(ctx, sx, sy, 3 * S, S, body); // head
    rect(ctx, sx + S, sy + S, S, (sh - 1) * S, body);
    rect(ctx, sx + 2 * S, sy + S, S, (sh - 1) * S, side);
    if (on) for (let k = 2; k < sh; k += 2) rect(ctx, sx, sy + k * S, S, S, side); // thread
  }
  rect(ctx, gx + 2 * S, y + h - S, gw - 4 * S, S, PAL.gold[2]);

  // right block: N DIGITS plate + LCD + key cap
  const rx = gx + gw + 4 * S;
  const rw = W - 28 - rx;
  panel(ctx, rx, y, rw, h, S, "#1E2557");
  rect(ctx, rx + S, y + S, 27 * S, h - 2 * S, PAL.gold[2]);
  rect(ctx, rx + 2 * S, y + S, 25 * S, S, PAL.gold[3]);
  draw5(ctx, "N", rx + Math.round((28 * S - measure5("N") * 2) / 2 / 2) * 2, y + 2 * S - 2, 2, "#5A1414");
  draw5(ctx, "DIGITS", rx + Math.round((28 * S - measure5("DIGITS") * 2) / 2 / 2) * 2, y + 7 * S - 2, 2, "#5A1414");
  const lx = rx + 28 * S;
  const lw = 34 * S;
  for (let gy = -2; gy < h / S + 2; gy++)
    for (let gx = -2; gx < lw / S + 2; gx++) {
      const inside = gx >= 0 && gx < lw / S && gy >= 0 && gy < h / S;
      if (!inside && (gx + gy) % 2 === 0 && !(gy < 0 && (gx < 0 || gx >= lw / S))) rect(ctx, lx + gx * S, y + gy * S, S, S, "#5FB88A");
    }
  rect(ctx, lx, y + S, lw, h - 2 * S, PAL.cardInk);
  rect(ctx, lx + S, y + 2 * S, lw - 2 * S, h - 4 * S, PAL.mint);
  // odometer roll between values over 6 frames
  const prevBits = ki > 0 ? KEY_STEPS[ki - 1].bits : st.bits;
  const a = digitsForBits(prevBits);
  const b = digitsForBits(st.bits);
  const roll = Math.min(1, (t - st.t) / 0.2);
  const val = Math.round(a + (b - a) * roll);
  draw5(ctx, String(val).padStart(5, "0"), lx + 3 * S, y + 3 * S, S, PAL.teal);
  const cx = lx + lw;
  keyIcon(ctx, cx + Math.round((rx + rw - cx - 8 * S) / 2 / S) * S, y + 4 * S, S, PAL.gold[2]);

  // watermark
  const ww = measure3(HANDLE) * 3;
  draw3(ctx, HANDLE, W - 30 - ww, y + h + 4 * S, 3, PAL.white);
};

// ------------------------------------------------------------------ cards

const titleLines = (title: string) =>
  title.split("|").map((line) => {
    const segs: { text: string; red: boolean }[] = [];
    line.split("*").forEach((p, i) => p && segs.push({ text: p, red: i % 2 === 1 }));
    return segs;
  });

const TITLE_SIZE = 14;
const CARD_TOP = 318;

const drawCardImage = (title: string, num?: number) => {
  const S = 4;
  const lines = titleLines(title);
  const lineW = lines.map((segs) => {
    const full = segs.map((s) => s.text).join("");
    return slabWidth(full, TITLE_SIZE);
  });
  const textW = Math.max(...lineW);
  const lineH = 14;
  const padX = 7;
  const capW = 5;
  const wU = textW + 2 * padX + 2 * capW + 6;
  const hU = lines.length * lineH + 9;
  const c = document.createElement("canvas");
  c.width = wU * S;
  c.height = hU * S;
  const ctx = c.getContext("2d")!;
  // outer ink, gold frame bevel, cream
  panel(ctx, 0, 0, wU * S, hU * S, S, PAL.gold[2]);
  rect(ctx, 2 * S, S, (wU - 4) * S, S, PAL.gold[3]);
  rect(ctx, S, 2 * S, S, (hU - 4) * S, PAL.gold[3]);
  rect(ctx, 2 * S, (hU - 2) * S, (wU - 4) * S, S, PAL.gold[1]);
  rect(ctx, (wU - 2) * S, 2 * S, S, (hU - 4) * S, PAL.gold[1]);
  rect(ctx, 3 * S, 3 * S, (wU - 6) * S, (hU - 6) * S, PAL.cardInk);
  rect(ctx, 4 * S, 4 * S, (wU - 8) * S, (hU - 8) * S, PAL.cream[3]);
  // hazard caps
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 4 * S : (wU - 4 - capW) * S;
    rect(ctx, x0 + (side === 0 ? capW * S : -S), 4 * S, S, (hU - 8) * S, PAL.cardInk);
    for (let yy = 0; yy < hU - 8; yy++)
      for (let xx = 0; xx < capW; xx++) {
        const on = Math.floor((xx + yy) / 2) % 2 === 0;
        rect(ctx, x0 + xx * S, (4 + yy) * S, S, S, on ? PAL.gold[2] : PAL.cardInk);
      }
  }
  // text
  lines.forEach((segs, li) => {
    let x = Math.round((wU - lineW[li]) / 2) - 1;
    const y = 5 + li * lineH;
    for (const s of segs) {
      const m = slabMask(s.text, TITLE_SIZE);
      void m;
      drawSlab(ctx, s.text, x * S, y * S, TITLE_SIZE, S, s.red ? PAL.red[2] : PAL.cardInk);
      x += slabWidth(s.text, TITLE_SIZE) + (s.text.endsWith(" ") ? 4 : 0);
    }
  });
  return { canvas: c, w: wU * S, h: hU * S, num };
};

const cardCache = new Map<string, ReturnType<typeof drawCardImage>>();
const cardImage = (card: Card) => {
  const k = card.title + (card.num ?? "");
  let img = cardCache.get(k);
  if (!img) {
    img = drawCardImage(card.title, card.num);
    cardCache.set(k, img);
  }
  return img;
};

const POP = [0.82, 1.08, 1.0];

const badge = (ctx: Ctx, cx: number, cy: number, n: number) => {
  const S = 4;
  const R = 7;
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d <= R) rect(ctx, cx + x * S, cy + y * S, S, S, d > R - 1.2 ? PAL.cardInk : y < -3 && d < R - 2 ? PAL.red[3] : PAL.red[2]);
    }
  draw5(ctx, String(n), cx - 2 * S, cy - 3.5 * S, S, PAL.cream[3]);
};

const ribbonImage = (text: string, red: boolean) => {
  const S = 4;
  const tw = 0;
  void tw;
  const textW = measure5(text);
  const wU = textW + 10;
  const hU = 13;
  const c = document.createElement("canvas");
  c.width = wU * S;
  c.height = hU * S;
  const ctx = c.getContext("2d")!;
  if (red) {
    panel(ctx, 0, 0, wU * S, hU * S, S, PAL.red[2], PAL.red[3], PAL.red[1]);
    draw5(ctx, text, 5 * S, 4 * S, S, PAL.cream[3]);
  } else {
    panel(ctx, 0, 0, wU * S, hU * S, S, PAL.red[2]);
    rect(ctx, 2 * S, 2 * S, (wU - 4) * S, (hU - 4) * S, PAL.cream[3]);
    draw5(ctx, text, 5 * S, 4 * S, S, PAL.red[2]);
  }
  return { canvas: c, w: wU * S, h: hU * S };
};
const ribbonCache = new Map<string, ReturnType<typeof ribbonImage>>();

const drawScaled = (ctx: Ctx, img: { canvas: HTMLCanvasElement; w: number; h: number }, cx: number, top: number, scale: number) => {
  const w = Math.round(img.w * scale);
  const h = Math.round(img.h * scale);
  ctx.drawImage(img.canvas, Math.round(cx - w / 2), Math.round(top + img.h / 2 - h / 2), w, h);
};

const drawCards = (ctx: Ctx, t: number) => {
  for (const card of CARDS) {
    if (t < card.t0 || t >= card.t1) continue;
    const img = cardImage(card);
    const k = step12(t - card.t0);
    const scale = POP[Math.min(k, POP.length - 1)];
    drawScaled(ctx, img, W / 2, CARD_TOP, scale);
    const left = W / 2 - img.w / 2;
    if (card.num) badge(ctx, left + 4, CARD_TOP + 2, card.num);
    if (k >= 1 && k < 6) star(ctx, left + 6, CARD_TOP - 2, 4, k < 4 ? 3 : 2);
    // ribbon: latest started
    const rib = [...card.ribbons].reverse().find((r) => t >= r.t);
    if (rib) {
      const key = rib.text + rib.red;
      let ri = ribbonCache.get(key);
      if (!ri) {
        ri = ribbonImage(rib.text, !!rib.red);
        ribbonCache.set(key, ri);
      }
      const rk = step12(t - rib.t);
      const drop = [-24, -8, 0][Math.min(rk, 2)];
      const top = CARD_TOP + img.h + 10 + drop;
      drawScaled(ctx, ri, W / 2, top, rk === 0 ? 0.9 : 1);
    }
  }
};

// ------------------------------------------------------------------ labels

const drawLabels = (ctx: Ctx, t: number, P: Projected) => {
  const S = 3;
  for (const l of LABELS) {
    if (t < l.t0 || t >= l.t1) continue;
    const a = P[l.anchor];
    if (!a || !a.visible) continue;
    const k = step12(t - l.t0);
    const chars = Math.min(l.text.length, Math.floor((t - l.t0) * 40) + 1);
    const shown = l.text.slice(0, chars);
    const tw = measure5(l.text) * S;
    const w = tw + 9 * S;
    const h = 13 * S;
    const x = l.side === "left" ? 36 : W - 36 - w;
    const y = Math.max(560, Math.min(1640, Math.round(a.y + (l.dy ?? 0))));
    const ax = Math.round(a.x / S) * S;
    const ay = Math.round(a.y / S) * S;
    const ex = l.side === "left" ? x + w : x;
    const ey = y + h / 2;
    // leader: horizontal from tag to anchor x, then vertical to anchor (white halo + ink)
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
    const sc = POP[Math.min(k, 2)];
    const ww = Math.round((w * sc) / S) * S;
    const hh = Math.round((h * sc) / S) * S;
    const xx = x + Math.round((w - ww) / 2 / S) * S;
    const yy = y + Math.round((h - hh) / 2 / S) * S;
    panel(ctx, xx, yy, ww, hh, S, PAL.cream[3], undefined, PAL.cream[2]);
    const tickX = l.side === "left" ? xx + S : xx + ww - 3 * S;
    rect(ctx, tickX, yy + S, 2 * S, hh - 2 * S, "#2BB3A3");
    if (k >= 1) draw5(ctx, shown, xx + (l.side === "left" ? 5 : 3) * S, yy + 3 * S, S, PAL.cardInk);
  }
};

// ------------------------------------------------------------------ effects

const ringWipe = (ctx: Ctx, t: number) => {
  for (const t0 of RING_WIPES) {
    const u = (t - t0) / 0.5;
    if (u < 0 || u > 1) continue;
    const S = 3;
    const R = 40 + u * 1200;
    const n = Math.ceil((2 * Math.PI * R) / S);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.round((W / 2 + Math.cos(a) * R) / S) * S;
      const y = Math.round((H / 2 + Math.sin(a) * R * 1.0) / S) * S;
      rect(ctx, x, y, S, S, PAL.gold[2]);
      const xi = Math.round((W / 2 + Math.cos(a) * (R - 9)) / S) * S;
      const yi = Math.round((H / 2 + Math.sin(a) * (R - 9)) / S) * S;
      if (i % 2 === 0) rect(ctx, xi, yi, S, S, PAL.gold[3]);
    }
  }
};

const x2Sprite = (ctx: Ctx, t: number) => {
  for (const t0 of X2_TIMES) {
    const u = (t - t0) / 0.7;
    if (u < 0 || u > 1) continue;
    const S = 6;
    const k = Math.floor(u * 0.7 * 12) / (0.7 * 12);
    const x = Math.round((W + 100 - k * (W + 300)) / S) * S;
    const y = 1700 + Math.round(Math.sin(k * 9) * 4) * S;
    for (let j = 1; j <= 3; j++) rect(ctx, x + 18 * S + j * 6 * S, y + 4 * S, 3 * S, 3 * S, j === 1 ? PAL.gold[3] : PAL.gold[1]);
    panel(ctx, x, y, 18 * S, 11 * S, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    draw5(ctx, "×2", x + 4 * S, y + 2 * S, S, PAL.cardInk);
  }
};

const stamp = (ctx: Ctx, t: number, P: Projected) => {
  const u = t - STAMP_T;
  if (u < 0 || u > 1.0) return;
  const k = step12(u);
  const scale = [1.7, 1.25, 0.95, 1.0][Math.min(k, 3)];
  const S = 6;
  const make = () => {
    const words = ["REAL", "KEY"];
    const size = 16;
    const ws = words.map((w) => slabWidth(w, size));
    const wU = Math.max(...ws) + 8;
    const hU = 2 * 15 + 6;
    const c = document.createElement("canvas");
    c.width = wU * S;
    c.height = hU * S;
    const cx = c.getContext("2d")!;
    words.forEach((w, i) => {
      const x = Math.round((wU - ws[i]) / 2);
      drawSlab(cx, w, (x + 1) * S, (2 + i * 15 + 1) * S, size, S, PAL.cardInk);
      drawSlab(cx, w, x * S, (2 + i * 15) * S, size, S, i === 0 ? PAL.gold[2] : PAL.red[3], PAL.red[1]);
    });
    return { canvas: c, w: wU * S, h: hU * S };
  };
  const img = stampCache ?? (stampCache = make());
  const a = P.lock;
  const cy = a ? a.y : 1100;
  ctx.save();
  ctx.translate(W / 2, cy);
  ctx.transform(1, -0.08, -0.22, 1, 0, 0);
  ctx.scale(scale, scale);
  ctx.drawImage(img.canvas, -img.w / 2, -img.h / 2);
  ctx.restore();
};
let stampCache: { canvas: HTMLCanvasElement; w: number; h: number } | null = null;

const plaques = (ctx: Ctx, t: number, P: Projected) => {
  if (t < 27.4 || t >= 34.4) return;
  const S = 4;
  const ki = keyIndexAt(t);
  const bits = t >= 28.0 ? KEY_STEPS[ki].bits : 12;
  const pl = (anchor: string | { x: number; y: number }, head: string, value: string, sub: string, t0: number, dx: number, dy: number) => {
    if (t < t0) return;
    const a = typeof anchor === "string" ? P[anchor] : anchor;
    if (!a) return;
    const k = step12(t - t0);
    const vw = measure5(value);
    const w = Math.max(measure5(head) * S, vw * S, measure5(sub) * 3) + 10 * S;
    const x = Math.round(Math.max(30, Math.min(W - 30 - w, a.x + dx - w / 2)) / S) * S;
    const y = Math.round((a.y + dy) / S) * S;
    const sc = POP[Math.min(k, 2)];
    ctx.save();
    ctx.translate(x + w / 2, y);
    ctx.scale(sc, sc);
    ctx.translate(-w / 2, 0);
    panel(ctx, 0, 0, w, 12 * S, S, PAL.gold[2], PAL.gold[3], PAL.gold[1]);
    draw5(ctx, head, (w - measure5(head) * S) / 2, 3 * S, S, "#5A1414");
    rect(ctx, S, 11 * S, w - 2 * S, 13 * S, PAL.cardInk);
    rect(ctx, 2 * S, 12 * S, w - 4 * S, 11 * S, PAL.mint);
    draw5(ctx, value, (w - vw * S) / 2, 15 * S, S, PAL.teal);
    rect(ctx, S, 24 * S, w - 2 * S, 8 * S, PAL.cardInk);
    draw5(ctx, sub, (w - measure5(sub) * 3) / 2, 25 * S + 2, 3, PAL.cream[3]);
    ctx.restore();
  };
  pl("mul", "MULTIPLY", "1 STEP", `${P_} × ${Q_} = ${N_}`, 27.6, 0, 6);
  const half = Math.round(bits / 2);
  const final = bits === 2048 && t >= KEY_STEPS[ki].t + 0.4;
  pl({ x: W / 2, y: 1640 }, "FACTOR", `2^${half} TRIES`, final ? "≈10^308, BRUTE FORCE" : "BRUTE FORCE", 27.9, 0, 0);
};

const sparks = (ctx: Ctx, t: number, P: Projected, work: number) => {
  if (work <= 0.01) return;
  const a = P.hasp;
  if (!a || !a.visible) return;
  const S = 3;
  for (let i = 0; i < 18; i++) {
    const speed = 0.5 + (i % 4) * 0.5; // periods divide 42 s
    const ph = (t * speed + random(`s${i}`)) % 1;
    const ang = -Math.PI * (0.15 + random(`a${i}`) * 0.9);
    const dist = 40 + ph * (160 + random(`d${i}`) * 220);
    const x = a.x + Math.cos(ang) * dist * 0.9;
    const y = a.y + Math.sin(ang) * dist * 0.5 + ph * ph * 260;
    if (random(`v${i}`) > work) continue;
    const c = ph < 0.3 ? PAL.white : ph < 0.7 ? PAL.spark : PAL.red[3];
    rect(ctx, Math.round(x / S) * S, Math.round(y / S) * S, S * (ph < 0.5 ? 2 : 1), S * (ph < 0.5 ? 2 : 1), c);
  }
  // glint on the shackle every 2 s
  const g = P.shackle;
  const u = (t % 2) / 2;
  if (g && g.visible && u < 0.2) star(ctx, g.x, g.y, 3, u < 0.1 ? 3 : 2);
};

const glints = (ctx: Ctx, t: number, P: Projected) => {
  const at = (anchor: string, t0: number) => {
    const u = t - t0;
    if (u < 0 || u > 0.45) return;
    const a = P[anchor];
    if (!a || !a.visible) return;
    const k = step12(u);
    star(ctx, a.x, a.y, 4, [2, 4, 3, 2, 1, 1][Math.min(k, 5)]);
  };
  at("mesh", 8.0);
  at("shackle", 15.25);
  at("shackle", 20.85);
  at("lcd", 14.75);
  at("lcd", 20.55);
};

export type UIState = { workshop: number };

export const drawUI = (ctx: Ctx, t: number, P: Projected, s: UIState) => {
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;
  sparks(ctx, t, P, s.workshop);
  glints(ctx, t, P);
  plaques(ctx, t, P);
  drawLabels(ctx, t, P);
  x2Sprite(ctx, t);
  stamp(ctx, t, P);
  ringWipe(ctx, t);
  drawCards(ctx, t);
  drawHUD(ctx, t);
};
