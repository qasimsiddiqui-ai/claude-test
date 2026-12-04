// Picture blocks: an SVG asset as self-drawing Paper line art (restyled with
// restyleSvg: one stroke weight, paper tones, red becomes the accent) with
// labels on leader lines and a magnifier lens; photos in a paper frame with
// their credit.

import React, { useMemo } from "react";
import { Img } from "remotion";
import { paperStyle as pp } from "@studio/formats";
import { accentOf, appear, F, inOut, progress, useScene } from "../kit";

type Of<T extends pp.PaperScene["type"]> = pp.PaperSceneOf<T>;

const SHAPES = /<(path|line|polyline|polygon|rect|circle|ellipse)\b/g;

/** Width over height of an SVG, from its viewBox (or width and height). */
export function svgAspect(svg: string) {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  const vb = /viewBox="([^"]+)"/.exec(root)?.[1]?.trim().split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) return vb[2]! / vb[3]!;
  const w = Number(/\bwidth="([\d.]+)/.exec(root)?.[1]);
  const h = Number(/\bheight="([\d.]+)/.exec(root)?.[1]);
  return w > 0 && h > 0 ? w / h : 1;
}

/**
 * The restyled SVG with every shape measured as length 1, so a CSS variable draws it on.
 * `renderWidth` is the width it is drawn at: strokes are set in its pixels and scale with
 * the drawing, so the pathLength draw-on completes at any size.
 */
export function lineArtMarkup(svg: string, mode: pp.PaperMode, accent: pp.AccentName, renderWidth: number) {
  const r = pp.restyleSvg(svg, { mode, accent, renderWidth, nonScalingStroke: false });
  const withLength = r.svg.replace(SHAPES, (m) => `${m} pathLength="1"`);
  const aspect = svgAspect(svg);
  // Size the root to its box and let the style variables draw it on.
  const sized = withLength.replace(/<svg\b([^>]*)>/, (m, attrs: string) => {
    const a = attrs.replace(/\s(width|height|preserveAspectRatio)="[^"]*"/g, "");
    return `<svg${a} width="100%" height="100%" preserveAspectRatio="xMidYMid meet"><style>.pa-draw *{stroke-dasharray:1 1;stroke-dashoffset:var(--pa-draw,0)}.pa-draw *{fill-opacity:var(--pa-fill,1)}</style>`;
  });
  return { markup: sized, aspect, analysis: r.analysis, ink: r.ink };
}

/** Where the drawing sits: as big as its box allows at its own proportions. */
const drawingBox = (L: pp.PaperLayout, aspect: number, hasCaption: boolean, lensRoom: number) => {
  const b0 = L.size === "16:9" ? { x: 200, y: L.body.y - 20, w: 1520, h: L.body.h + 10 } : hasCaption ? L.body : L.stage;
  // In tall frames a magnifier sits on the drawing's lower edge (half over it), so the drawing keeps most of the stage.
  const b = !lensRoom ? b0 : L.size === "9:16" ? { ...b0, h: b0.h - lensRoom * 0.55 } : { ...b0, w: b0.w - lensRoom };
  const w = Math.min(b.w, b.h * aspect);
  const h = w / aspect;
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
};

export const IllustrationBlock: React.FC<{ scene: Of<"illustration"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const svg = c.loaded.svgs[scene.svg];
  const lensR = L.size === "16:9" ? 220 : L.size === "1:1" ? 140 : 190;
  const B = drawingBox(L, svg ? svgAspect(svg) : 1, Boolean(scene.caption), scene.magnify ? lensR * 2 + 70 : 0);
  const art = useMemo(() => (svg ? lineArtMarkup(svg, c.mode, c.accent, B.w) : null), [svg, c.mode, c.accent, B.w]);
  if (!art) return null;
  const p = progress(c.frame, sched.beats.draw!, sched.beats.drawEnd!, inOut);
  const fill = progress(c.frame, sched.beats.draw! + (sched.beats.drawEnd! - sched.beats.draw!) * 0.55, sched.beats.drawEnd! + fps * 0.3);
  const ca = appear(c, sched.beats.caption!, 0.5);
  const accent = c.mode === "dark" ? accentOf(c).hot : accentOf(c).base;
  const cf = scene.caption ? pp.fit(scene.caption, R.illustration.caption) : null;
  const drawing = (
    <div className="pa-draw" style={{ width: "100%", height: "100%", ["--pa-draw" as string]: String(1 - p), ["--pa-fill" as string]: String(fill) }} dangerouslySetInnerHTML={{ __html: art.markup }} />
  );
  const mag = scene.magnify;
  const magAt = sched.beats.magnify;
  return (
    <>
      {cf ? (
        <div style={{ position: "absolute", left: L.head.x, top: L.head.y, width: L.head.w, opacity: ca, transform: `translateY(${(1 - ca) * 14}px)` }}>
          <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: cf.size, lineHeight: 1.12, color: c.ink.head }}>{scene.caption}</div>
          {scene.sub ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: R.illustration.sub.max, letterSpacing: 3, color: accent, marginTop: 14 }}>{scene.sub.toUpperCase()}</div> : null}
        </div>
      ) : null}
      <div style={{ position: "absolute", left: B.x, top: B.y, width: B.w, height: B.h }}>{drawing}</div>
      {(scene.labels ?? []).map((l, i) => {
        const beat = sched.beats[`label:${i}`]!;
        const a = appear(c, beat, 0.45);
        if (a <= 0) return null;
        const px = B.x + l.x * B.w;
        const py = B.y + l.y * B.h;
        const lf = pp.fit(l.text, R.illustration.label);
        const tw = pp.textWidth(l.text, R.illustration.label.font, lf.size) + 20;
        const off = L.size === "16:9" ? 120 : 90;
        let side = l.side ?? (l.x < 0.5 ? "left" : "right");
        // Keep the label inside the frame: flip it to the other side when it would run off.
        if (side === "left" && px - off - tw < L.safe.x) side = px + off + tw < L.safe.x + L.safe.w ? "right" : "above";
        if (side === "right" && px + off + tw > L.safe.x + L.safe.w) side = px - off - tw > L.safe.x ? "left" : "above";
        let [lx, ly] = side === "left" ? [px - off, py - off * 0.6] : side === "right" ? [px + off, py - off * 0.6] : side === "above" ? [px, py - off] : [px, py + off];
        if (side === "above" || side === "below") lx = Math.max(L.safe.x + tw / 2, Math.min(L.safe.x + L.safe.w - tw / 2, lx));
        ly = Math.max(L.stage.y + lf.size * 1.3, ly);
        const lineP = progress(c.frame, beat, beat + fps * 0.35);
        return (
          <React.Fragment key={i}>
            <svg width={L.width} height={L.height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}>
              <circle cx={px} cy={py} r={9 * a} fill={accent} />
              <line x1={px} y1={py} x2={px + (lx - px) * lineP} y2={py + (ly - py) * lineP} stroke={c.ink.head} strokeWidth={2.5} />
            </svg>
            <div
              style={{
                position: "absolute",
                left: lx,
                top: ly,
                transform: `translate(${side === "left" ? "-100%" : side === "right" ? "0" : "-50%"}, ${side === "below" ? "0" : "-100%"}) translate(${side === "left" ? -10 : side === "right" ? 10 : 0}px, ${(1 - a) * 10}px)`,
                opacity: a,
                fontFamily: F.serif,
                fontStyle: "italic",
                fontWeight: 500,
                fontSize: lf.size,
                color: c.ink.head,
                whiteSpace: "nowrap",
                // A tab behind the name, so it reads over the drawing's white plates too.
                background: c.mode === "dark" ? "rgba(26,26,26,0.88)" : "rgba(255,255,255,0.94)",
                padding: "4px 14px 8px",
                boxShadow: "0 8px 24px rgba(0,0,0,0.3)",
              }}
            >
              {l.text}
            </div>
          </React.Fragment>
        );
      })}
      {mag && magAt !== undefined
        ? (() => {
            const a = appear(c, magAt, 0.6);
            if (a <= 0) return null;
            const px = B.x + mag.x * B.w;
            const py = B.y + mag.y * B.h;
            const zoom = mag.zoom ?? 2.5;
            // The lens sits up and to the side of the detail it enlarges.
            // The lens sits below the drawing when there is room (tall frames), else beside the detail.
            // Tall frames: on the drawing's lower edge, on the side away from the detail. Otherwise beside the drawing, else beside the detail.
            const below = L.size === "9:16" && B.y + B.h + lensR * 1.05 <= L.stage.y + L.stage.h;
            const roomRight = L.safe.x + L.safe.w - (B.x + B.w);
            const roomLeft = B.x - L.safe.x;
            const beside = roomRight >= lensR * 2 + 60 ? B.x + B.w + lensR + 50 : roomLeft >= lensR * 2 + 60 ? B.x - lensR - 50 : null;
            const side = mag.x < 0.5 ? B.x + B.w * 0.8 : B.x + B.w * 0.2;
            const lx = below ? Math.min(L.safe.x + L.safe.w - lensR - 10, Math.max(L.safe.x + lensR + 10, side)) : (beside ?? Math.min(L.safe.x + L.safe.w - lensR - 10, Math.max(L.safe.x + lensR + 10, px + (mag.x < 0.5 ? lensR * 1.25 : -lensR * 1.25))));
            const ly = below ? B.y + B.h : beside !== null ? Math.max(L.stage.y + lensR, Math.min(L.stage.y + L.stage.h - lensR - 60, py)) : Math.max(L.stage.y + lensR, py - lensR * 0.9);
            return (
              <>
                <svg width={L.width} height={L.height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: a }}>
                  <circle cx={px} cy={py} r={lensR / zoom} fill="none" stroke={c.ink.head} strokeWidth={2.5} strokeDasharray="6 6" />
                  <line x1={px} y1={py} x2={lx} y2={ly} stroke={c.ink.head} strokeWidth={2} opacity={0.6} />
                </svg>
                <div style={{ position: "absolute", left: lx - lensR, top: ly - lensR, width: lensR * 2, height: lensR * 2, transform: `scale(${0.7 + 0.3 * a})`, opacity: a }}>
                  <div style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden", background: pp.PALETTE.paperDeep, border: `6px solid ${c.ink.head}`, boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
                    <div style={{ position: "absolute", left: lensR - mag.x * B.w * zoom, top: lensR - mag.y * B.h * zoom, width: B.w * zoom, height: B.h * zoom }}>{drawing}</div>
                  </div>
                  {mag.label ? (
                    <div style={{ position: "absolute", left: below ? (lx + lensR + 30 + pp.textWidth(mag.label, R.illustration.label.font, R.illustration.label.max) < L.safe.x + L.safe.w ? lensR * 2 + 30 : -30) : lensR, top: below ? lensR - 20 : lensR * 2 + 22, transform: below ? (lx + lensR + 30 + pp.textWidth(mag.label, R.illustration.label.font, R.illustration.label.max) < L.safe.x + L.safe.w ? "none" : "translateX(-100%)") : "translateX(-50%)", fontFamily: F.serif, fontStyle: "italic", fontSize: R.illustration.label.max, color: c.ink.head, whiteSpace: "nowrap" }}>{mag.label}</div>
                  ) : null}
                </div>
              </>
            );
          })()
        : null}
    </>
  );
};

// ---------------------------------------------------------------------------

export const PhotoBlock: React.FC<{ scene: Of<"photo"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const n = scene.photos.length;
  const wide = L.size === "16:9";
  const single = n === 1;
  const fw = single ? (wide ? 1060 : L.size === "1:1" ? 800 : L.stage.w) : wide ? 700 : L.size === "1:1" ? 560 : 700;
  const fh = single ? (wide ? 660 : L.size === "1:1" ? 470 : 700) : wide ? 470 : L.size === "1:1" ? 380 : 480;
  const spots = single
    ? [{ x: wide ? 220 : (L.width - fw) / 2, y: L.stage.y + (wide ? 40 : L.size === "1:1" ? 40 : 60), rot: -1.2 }]
    : wide
      ? [
          { x: 150, y: 170, rot: -4.5 },
          { x: 760, y: 300, rot: 3.5 },
          { x: 1080, y: 130, rot: -2 },
        ]
      : L.size === "1:1"
        ? [
            { x: 70, y: 130, rot: -4.5 },
            { x: 440, y: 330, rot: 4 },
            { x: 160, y: 470, rot: -2 },
          ]
        : [
            { x: 70, y: 290, rot: -4.5 },
            { x: 310, y: 720, rot: 4 },
            { x: 110, y: 1000, rot: -2.5 },
          ];
  const pad = single ? 18 : 14;
  const creditH = single ? 52 : 44;
  return (
    <>
      {scene.photos.map((ph, i) => {
        const beat = sched.beats[`photo:${i}`]!;
        const a = appear(c, beat, 0.55);
        if (a <= 0) return null;
        const s = spots[i]!;
        const t = (c.frame - beat) / fps;
        const kb = 1 + 0.06 * Math.min(1, Math.max(0, t / 8));
        const cf = pp.fit(ph.credit, { ...R.photo.credit, width: fw - pad * 2 });
        const lf = ph.label ? pp.fit(ph.label, R.photo.label) : null;
        return (
          <React.Fragment key={i}>
            <div
              style={{
                position: "absolute",
                left: s.x,
                top: s.y,
                width: fw,
                height: fh + creditH,
                background: pp.PALETTE.lightHi,
                padding: pad,
                paddingBottom: 0,
                boxSizing: "border-box",
                boxShadow: "0 24px 60px rgba(0,0,0,0.45)",
                transform: `translateY(${(1 - a) * 70}px) rotate(${s.rot}deg) scale(${1.03 - 0.03 * a})`,
                opacity: a,
              }}
            >
              <div style={{ width: fw - pad * 2, height: fh - pad, overflow: "hidden", background: "#222" }}>
                <Img src={c.src(ph.src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: ph.focus ?? "50% 50%", transform: `scale(${kb})`, filter: "saturate(0.9) contrast(1.02)" }} />
              </div>
              <div style={{ height: creditH, display: "flex", alignItems: "center", fontFamily: F.mono, fontWeight: 500, fontSize: cf.size, letterSpacing: 0.5, color: "#6A6A6A", whiteSpace: "nowrap", overflow: "hidden" }}>{ph.credit}</div>
            </div>
            {lf && single ? (
              <div style={{ position: "absolute", left: s.x + (wide ? fw + 60 : 0), top: wide ? s.y + fh - 120 : s.y + fh + creditH + 50, width: wide ? 460 : fw, opacity: appear(c, beat + fps * 0.4, 0.5) }}>
                <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: lf.size, color: c.ink.head, lineHeight: 1.12 }}>{ph.label}</div>
                {ph.sub ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: R.photo.sub.max, letterSpacing: 3, color: c.mode === "dark" ? accentOf(c).hot : accentOf(c).base, marginTop: 12 }}>{ph.sub.toUpperCase()}</div> : null}
              </div>
            ) : null}
            {lf && !single ? (
              <div style={{ position: "absolute", left: s.x + 24, top: s.y + fh - 60, transform: `rotate(${s.rot}deg)`, opacity: appear(c, beat + fps * 0.4, 0.5), fontFamily: F.serif, fontWeight: 600, fontSize: lf.size * 0.8, color: "#fff", textShadow: "0 2px 12px rgba(0,0,0,0.8)" }}>{ph.label}</div>
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
};
