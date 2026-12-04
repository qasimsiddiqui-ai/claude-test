// Type-led blocks: title cards (title, chapter, term, date), article cards
// with the highlighter, quote cards, the ending.

import React from "react";
import { paperStyle as pp } from "@studio/formats";
import { stripMarkup } from "@studio/video-spec";
import { accentOf, appear, F, Highlighted, MonoTyped, outQuart, progress, Rich, typed, useScene } from "../kit";

type Of<T extends pp.PaperScene["type"]> = pp.PaperSceneOf<T>;

const accentInk = (c: ReturnType<typeof useScene>) => (c.mode === "dark" ? accentOf(c).hot : accentOf(c).base);

// ---------------------------------------------------------------------------

export const TitleBlock: React.FC<{ scene: Of<"title"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched } = c;
  const kind = scene.kind ?? "title";
  const t0 = sched.beats.title!;
  const subAt = sched.beats.sub!;
  const accent = accentInk(c);
  const wide = L.size === "16:9";
  const cy = L.stage.y + L.stage.h * (L.size === "9:16" ? 0.48 : 0.47);

  if (kind === "date") {
    const f = pp.fit(scene.title, R.title.date);
    const t = typed(c, stripMarkup(scene.title), t0, 26);
    const done = t0 + Math.ceil((stripMarkup(scene.title).length / 26) * c.fps);
    return (
      <div style={{ position: "absolute", left: L.stage.x, width: L.stage.w, top: cy, transform: "translateY(-50%)", textAlign: "center" }}>
        <div style={{ fontFamily: F.serif, fontWeight: 500, fontSize: f.size, color: c.ink.head, lineHeight: 1.1 }}>
          <span>{t.shown}</span>
          <span style={{ visibility: "hidden" }}>{t.hidden}</span>
        </div>
        {scene.kicker ? (
          <div style={{ display: "flex", justifyContent: "center", marginTop: f.size * 0.35 }}>
            <MonoTyped text={scene.kicker.toUpperCase()} at={done} size={R.title.kicker.max} color={c.ink.grey} />
          </div>
        ) : null}
        {scene.sub ? <div style={{ fontFamily: F.serif, fontStyle: "italic", fontSize: R.title.sub.max * 0.8, color: c.ink.grey, marginTop: 18, opacity: appear(c, subAt) }}>{scene.sub}</div> : null}
      </div>
    );
  }

  if (kind === "term") {
    const f = pp.fit(stripMarkup(scene.title), R.title.term);
    const a = appear(c, t0, 0.7);
    const s = appear(c, subAt, 0.5);
    const sub = scene.sub ? pp.fit(scene.sub, { ...R.title.sub, max: Math.round(f.size * 0.42) }) : null;
    return (
      <div style={{ position: "absolute", left: wide ? 200 : L.stage.x, width: wide ? 1500 : L.stage.w, top: cy, transform: "translateY(-55%)" }}>
        <div style={{ fontFamily: F.grotesk, fontWeight: 300, fontSize: f.size, lineHeight: 1.0, color: pp.PALETTE.ice, letterSpacing: -f.size * 0.02, opacity: a, transform: `translateX(${(1 - a) * -30}px)` }}>
          {f.lines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
        {sub ? (
          <div style={{ fontFamily: F.serif, fontWeight: 500, fontSize: sub.size, color: c.ink.head, textAlign: "right", marginTop: f.size * 0.08, marginRight: wide ? 220 : 20, opacity: s, transform: `translateY(${(1 - s) * 16}px)` }}>
            {scene.sub}
          </div>
        ) : null}
      </div>
    );
  }

  const rule = R.title.title;
  const f = pp.fit(scene.title, rule);
  const lh = f.size * (rule.lineHeight ?? 1.04);
  const number = kind === "chapter" && scene.number !== undefined ? String(scene.number).padStart(2, "0") : null;
  const x = wide ? 160 : L.stage.x;
  const bar = progress(c.frame, t0 + c.fps * 0.25, t0 + c.fps * 0.95);
  const sub = scene.sub ? pp.fit(scene.sub, R.title.sub) : null;
  return (
    <div style={{ position: "absolute", left: x, width: wide ? 1500 : L.stage.w, top: cy, transform: "translateY(-50%)" }}>
      {number ? (
        <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: f.size * 1.5, lineHeight: 0.9, color: "transparent", WebkitTextStroke: `3px ${accent}`, opacity: appear(c, t0, 0.6), marginBottom: f.size * 0.2 }}>{number}</div>
      ) : null}
      {scene.kicker ? (
        <div style={{ marginBottom: f.size * 0.28 }}>
          <MonoTyped text={scene.kicker.toUpperCase()} at={t0} size={R.title.kicker.max} color={accent} />
        </div>
      ) : null}
      <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: f.size, lineHeight: `${lh}px`, color: c.ink.head, letterSpacing: -f.size * 0.025 }}>
        {f.lines.map((line, i) => {
          const a = appear(c, t0 + Math.round(i * 0.12 * c.fps), 0.55);
          return (
            <div key={i} style={{ overflow: "hidden", height: lh }}>
              <div style={{ transform: `translateY(${(1 - a) * lh * 0.9}px)`, opacity: a }}>
                <Rich text={line} accent={accent} />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ height: 6, width: (wide ? 180 : 140) * bar, background: accent, marginTop: f.size * 0.3 }} />
      {sub ? (
        <div style={{ fontFamily: F.serif, fontStyle: "italic", fontWeight: 400, fontSize: sub.size, color: c.ink.body, marginTop: 28, opacity: appear(c, subAt), transform: `translateY(${(1 - appear(c, subAt)) * 14}px)` }}>{scene.sub}</div>
      ) : null}
    </div>
  );
};

// ---------------------------------------------------------------------------

/** The outlet as a plain label in a box: a neutral stand-in for a masthead, in the style's own type. */
const OutletBox: React.FC<{ outlet: string; light: boolean; size: number; opacity: number }> = ({ outlet, light, size, opacity }) => (
  <div
    style={{
      display: "inline-block",
      fontFamily: F.mono,
      fontWeight: 500,
      fontSize: size,
      letterSpacing: size * 0.16,
      color: light ? "#5C5C5C" : "#BDBDBD",
      background: light ? "#E3E3E3" : "rgba(0,0,0,0.28)",
      padding: `${size * 0.45}px ${size * 0.8}px`,
      borderRadius: 6,
      opacity,
    }}
  >
    {outlet.toUpperCase()}
  </div>
);

export const HeadlineBlock: React.FC<{ scene: Of<"headline"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const light = scene.variant === "light";
  const W = pp.cardWidth(L);
  const x = (L.width - W) / 2;
  const metaSize = R.headline.meta.max;
  const cardAt = sched.beats.card!;
  const enter = appear(c, cardAt, 0.55);
  const hl = progress(c.frame, sched.beats.highlight!, sched.beats.highlight! + fps * 0.6, outQuart);
  const bodyA = appear(c, sched.beats.body ?? cardAt, 0.5);
  const bhl = sched.beats.bodyHighlight !== undefined ? progress(c.frame, sched.beats.bodyHighlight, sched.beats.bodyHighlight + fps * 0.6, outQuart) : 0;
  const head = light ? pp.PALETTE.headOnLight : pp.PALETTE.white;
  const grey = light ? "#6E6E6E" : pp.PALETTE.grey;
  const boxSize = Math.round(metaSize * 0.9);
  const stack = scene.stack ?? [];
  const sheetW = W * 0.9;
  // Earlier headlines fan down from the top of the stage, one under the other so every headline stays
  // readable; the main card lands under the fan (centred in the room left).
  const sheets = stack.map((st) => {
    const sf = pp.fit(st.headline, { ...R.headline.stack, width: sheetW - 64 });
    return { sf, h: 26 + (L.type.sub - 6) * 1.2 + 10 + sf.lines.length * sf.size * 1.15 + 22 };
  });
  // Tilted sheets: leave each one's full height (plus the tilt) so no headline is covered.
  const step = (h: number) => Math.round(h + 18);
  const fanTop = L.stage.y - (L.size === "16:9" ? 20 : 0);
  const fanBottom = sheets.length ? fanTop + sheets.slice(0, -1).reduce((a, x) => a + step(x.h), 0) + sheets[sheets.length - 1]!.h : L.stage.y;
  const room = sheets.length ? { y: fanBottom + 56 + 24, h: L.stage.y + L.stage.h - (fanBottom + 80) } : { y: L.stage.y, h: L.stage.h };
  // The card's type, at most a fifth smaller when the fan leaves it less room, so its foot stays clear of the captions.
  const sizeCard = (k: number) => {
    const hf = pp.fit(scene.headline, { ...R.headline.headline, max: Math.round(R.headline.headline.max * k) });
    const bf = scene.body ? pp.fit(`“${scene.body}”`, { ...R.headline.body, max: Math.round(R.headline.body.max * k) }) : null;
    return { hf, bf, height: boxSize * 2.4 + 30 + hf.height + metaSize * 2.2 + (bf ? bf.height + 40 : 0) };
  };
  let card = sizeCard(1);
  for (let k = 0.96; sheets.length && card.height > room.h && k >= 0.8; k -= 0.04) card = sizeCard(k);
  const { hf, bf, height } = card;
  const top = room.y + Math.max(0, (room.h - height) * 0.5);
  return (
    <>
      {stack.map((s, i) => {
        const at = sched.beats[`stack:${i}`]!;
        const a = appear(c, at, 0.5);
        if (a <= 0) return null;
        const sf = sheets[i]!.sf;
        const rot = [-1.6, 1.2, -0.8][i % 3]!;
        const y = fanTop + sheets.slice(0, i).reduce((acc, x) => acc + step(x.h), 0);
        const dim = 1 - 0.3 * enter;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: (L.width - sheetW) / 2 + [-18, 22, -6][i % 3]!,
              width: sheetW,
              top: y,
              transform: `translateY(${(1 - a) * 50}px) rotate(${rot}deg)`,
              opacity: a * dim,
              background: "#ECECEC",
              boxShadow: "0 14px 40px rgba(0,0,0,0.35)",
              padding: "26px 32px 22px",
            }}
          >
            <div style={{ fontFamily: F.mono, fontSize: L.type.sub - 6, letterSpacing: 2, color: "#7A7A7A", marginBottom: 10 }}>
              {s.outlet.toUpperCase()} · {s.date}
            </div>
            <div style={{ fontFamily: F.grotesk, fontWeight: 700, fontSize: sf.size, lineHeight: 1.15, color: "#2A2A2A" }}>{s.headline}</div>
          </div>
        );
      })}
      <div style={{ position: "absolute", left: 0, width: L.width, top, opacity: enter, transform: `translateY(${(1 - enter) * 60}px)` }}>
        <div
          style={{
            position: "absolute",
            left: light ? x - 48 : 0,
            right: light ? L.width - x - W - 48 : 0,
            top: -56,
            bottom: -56,
            background: light ? pp.PALETTE.lightHi : stack.length ? "rgba(36,36,36,0.96)" : "rgba(255,255,255,0.045)",
            boxShadow: light ? "0 24px 60px rgba(0,0,0,0.35)" : undefined,
          }}
        />
        <div style={{ position: "relative", marginLeft: x, width: W }}>
          <div style={{ textAlign: L.size === "16:9" ? "center" : "left", marginBottom: 30 }}>
            <OutletBox outlet={scene.outlet} light={light} size={boxSize} opacity={1} />
          </div>
          <div style={{ fontFamily: F.grotesk, fontWeight: 700, fontSize: hf.size, lineHeight: 1.14, color: head, letterSpacing: -hf.size * 0.008 }}>
            <Highlighted text={scene.headline} phrase={scene.highlight} p={hl} color={head} />
          </div>
          <div style={{ fontFamily: F.grotesk, fontWeight: 500, fontSize: metaSize, color: grey, marginTop: 22 }}>
            {scene.byline ? `${scene.byline} | ` : ""}
            {scene.outlet} <span style={{ opacity: 0.6, margin: "0 6px" }}>·</span> {scene.date}
          </div>
          {bf ? (
            <div style={{ fontFamily: F.grotesk, fontWeight: 400, fontSize: bf.size, lineHeight: 1.36, color: grey, marginTop: 36, opacity: bodyA }}>
              <Highlighted text={`“${scene.body}”`} phrase={scene.bodyHighlight} p={bhl} color={light ? "#555" : "#B5B5B5"} />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------

export const QuoteBlock: React.FC<{ scene: Of<"quote"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const light = c.mode === "light";
  const W = pp.quoteWidth(L) + 38;
  const x = (L.width - W) / 2;
  const qf = pp.fit(`“${scene.quote}”`, R.quote.quote);
  const hfit = scene.headline ? pp.fit(scene.headline, R.quote.headline) : null;
  const cardAt = sched.beats.card!;
  const a = appear(c, cardAt, 0.55);
  const barP = progress(c.frame, cardAt + fps * 0.15, cardAt + fps * 0.7);
  const hl = progress(c.frame, sched.beats.highlight!, sched.beats.highlight! + fps * 0.65, outQuart);
  const text = light ? pp.PALETTE.bodyOnLight : pp.PALETTE.body;
  const grey = light ? "#7A7A7A" : pp.PALETTE.grey;
  const boxSize = Math.round(R.headline.meta.max * 0.9);
  const speakerSize = scene.speaker ? pp.fit(scene.speaker, R.quote.speaker).size : 0;
  const height = boxSize * 2.4 + 60 + qf.height + (scene.speaker ? speakerSize * 1.6 : 0) + 70 + (hfit ? hfit.height + 40 : 40);
  const top = L.stage.y + Math.max(0, (L.stage.h - height) * 0.45);
  const late = appear(c, cardAt + fps * 0.35, 0.5);
  return (
    <div style={{ position: "absolute", left: x, width: W, top, opacity: a, transform: `translateY(${(1 - a) * 40}px)` }}>
      <div style={{ textAlign: "center", marginBottom: 56 }}>
        <OutletBox outlet={scene.outlet} light={light} size={boxSize} opacity={1} />
      </div>
      <div style={{ display: "flex", gap: 30 }}>
        <div style={{ width: 8, background: pp.PALETTE.highlighter, flexShrink: 0, transformOrigin: "top", transform: `scaleY(${barP})` }} />
        <div style={{ fontFamily: F.grotesk, fontWeight: 450, fontSize: qf.size, lineHeight: 1.32, color: text }}>
          <Highlighted text={`“${scene.quote}”`} phrase={scene.highlight} p={hl} color={text} />
        </div>
      </div>
      {scene.speaker ? (
        <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: speakerSize, color: light ? pp.PALETTE.headOnLight : pp.PALETTE.white, marginTop: 26, marginLeft: 38, opacity: late }}>— {scene.speaker}</div>
      ) : null}
      <div style={{ textAlign: "right", marginTop: 56, opacity: late }}>
        {hfit ? <div style={{ fontFamily: F.grotesk, fontWeight: 700, fontSize: hfit.size, lineHeight: 1.2, color: light ? "#2A2A2A" : pp.PALETTE.white }}>{scene.headline}</div> : null}
        <div style={{ fontFamily: F.grotesk, fontWeight: 500, fontSize: L.type.source, color: grey, marginTop: 8 }}>
          {scene.outlet} <span style={{ opacity: 0.6, margin: "0 6px" }}>|</span> {scene.date}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------

export const EndingBlock: React.FC<{ scene: Of<"ending">; handle: string }> = ({ scene, handle }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const wide = L.size === "16:9";
  const accent = accentInk(c);
  const tf = pp.fit(scene.title, R.ending.title);
  const x = wide ? 160 : L.stage.x;
  const w = wide ? 820 : L.stage.w;
  const ta = appear(c, sched.beats.title!, 0.6);
  const qa = appear(c, sched.beats.question!, 0.5);
  const sa = appear(c, sched.beats.sources!, 0.6);
  const srcSize = R.ending.source.max;
  // The source list rolls up slowly, under its heading, only as far as it is longer than the room left.
  const listTop = wide ? L.stage.y + 10 : L.stage.y + L.stage.h * (L.size === "9:16" ? 0.42 : 0.46);
  const listH = wide ? L.stage.h - 120 : L.stage.h * (L.size === "9:16" ? 0.5 : 0.42);
  const headH = L.type.sub + 18;
  const textH = scene.sources.reduce((h, s) => h + pp.fit(s, R.ending.source).lines.length * srcSize * 1.35 + srcSize * 0.5, 0) + (scene.credits ? L.type.source * 3 : 0);
  const over = Math.max(0, textH - (listH - headH));
  const roll = Math.min(over, Math.max(0, ((c.frame - sched.beats.sources!) / fps) * (L.size === "9:16" ? 10 : 7) - 20));
  return (
    <>
      <div style={{ position: "absolute", left: x, width: w, top: L.stage.y + (L.size === "9:16" ? 40 : 0) }}>
        <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: tf.size, lineHeight: 1.05, color: c.ink.head, letterSpacing: -tf.size * 0.025, opacity: ta, transform: `translateY(${(1 - ta) * 30}px)` }}>
          {tf.lines.map((l, i) => (
            <div key={i}>
              <Rich text={l} accent={accent} />
            </div>
          ))}
        </div>
        {scene.question ? <div style={{ fontFamily: F.serif, fontStyle: "italic", fontSize: L.type.label * 0.82, color: c.ink.body, marginTop: 30, opacity: qa }}>{scene.question}</div> : null}
      </div>
      <div style={{ position: "absolute", left: wide ? 1060 : x, width: wide ? 700 : w, top: listTop, height: listH, opacity: sa, display: "flex", flexDirection: "column" }}>
        <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: L.type.sub, letterSpacing: 4, color: accent, height: headH, flexShrink: 0 }}>SOURCES</div>
        <div style={{ flex: 1, overflow: "hidden" }}>
        <div style={{ transform: `translateY(${-roll}px)` }}>
          {scene.sources.map((s, i) => (
            <div key={i} style={{ fontFamily: F.grotesk, fontWeight: 500, fontSize: srcSize, lineHeight: 1.35, color: c.ink.grey, marginBottom: srcSize * 0.5, opacity: appear(c, sched.beats.sources! + Math.round(i * 0.12 * fps), 0.4) }}>
              {s}
            </div>
          ))}
          {scene.credits ? <div style={{ fontFamily: F.mono, fontSize: L.type.source - 2, color: c.ink.dim, marginTop: 12 }}>{scene.credits}</div> : null}
        </div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, width: L.width, top: L.stage.y + L.stage.h - (wide ? 20 : 70), textAlign: "center", fontFamily: F.serif, fontStyle: "italic", fontWeight: 700, fontSize: L.type.label * 0.9, color: c.ink.head, opacity: appear(c, sched.beats.sources! + fps * 0.5, 0.6) }}>
        {handle}
      </div>
    </>
  );
};
