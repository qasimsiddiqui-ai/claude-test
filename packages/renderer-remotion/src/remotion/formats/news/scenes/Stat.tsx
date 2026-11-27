import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeOut, pop, ramp } from "../../../shared/anim";
import type { NewsStatScene } from "../types";
import { Earth, DotGrid, LineIcon, Orbit, Sparkline, Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, DISPLAY_CHAR_EM, displayStyle, Flag, ImageLabel, Kicker, panelStyle, Photo, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../ui";

// A big number with a label; below it people chips, tag chips or a line chart.
export const Stat: React.FC<SceneProps<NewsStatScene>> = ({ scene, duration, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const tone = scene.tone === "accent2" ? t.accent2 : t.accent;
  const big = pop(frame, fps, 2, 12, 0.8);
  const lowerAt = lines.length > 1 ? lines[1].start : Math.round(lines[0].start + (lines[0].end - lines[0].start) * 0.4);

  // Count the leading number up: "100+" -> 0+ ... 100+.
  let shown = scene.value;
  const m = scene.value.match(/^(\D*)([\d,.]+)(.*)$/);
  if (scene.countUp && m) {
    const target = parseFloat(m[2].replace(/,/g, ""));
    const decimals = (m[2].split(".")[1] ?? "").length;
    const v = interpolate(frame, [2, 34], [0, target], { ...clamp, easing: easeOut });
    shown = `${m[1]}${v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${m[3]}`;
  }
  // Fit the number to the width. Anton's %, + and digits are wider than its
  // average letter, so estimate per glyph (em widths measured on renders).
  const glyphEm = (ch: string) => (ch === "%" ? 0.86 : ch === "+" ? 0.62 : ch === "-" ? 0.42 : /\d/.test(ch) ? 0.56 : DISPLAY_CHAR_EM * 1.05);
  const valueEm = [...scene.value].reduce((sum, ch) => sum + glyphEm(ch), 0);
  const valueSize = Math.min(400, Math.floor((scene.icon ? 700 : 940) / Math.max(0.5, valueEm)));

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <Backdrop t={frame} seed={`stat${scene.value}`} />}
      {scene.illustration === "earth" ? <Earth t={frame} top={1030} /> : null}
      {scene.illustration === "orbit" ? <Orbit t={frame} progress={ramp(frame, 4, 40)} cy={700} /> : null}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg}cc 0%, ${t.bg}66 50%, ${t.bg}b3 100%)` }} />

      {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} color={tone} style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE }} /> : null}

      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 370, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div
          style={{
            ...displayStyle(valueSize),
            lineHeight: 0.9,
            color: tone,
            scale: String(interpolate(big, [0, 1], [1.25, 1])),
            opacity: interpolate(big, [0, 0.2], [0, 1], clamp),
            transformOrigin: "left center",
            textShadow: "0 14px 40px rgba(0,0,0,0.5)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {shown}
        </div>
        {scene.icon ? (
          <div style={{ width: 230, height: 230, borderRadius: 115, background: `${tone}1f`, border: `3px solid ${tone}55`, display: "flex", alignItems: "center", justifyContent: "center", opacity: ramp(frame, 6, 10) }}>
            <LineIcon kind={scene.icon} size={150} color={tone} progress={ramp(frame, 8, 30)} strokeWidth={5} />
          </div>
        ) : null}
      </div>

      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 370 + valueSize * 0.9 + 30, bottom: 1920 - STAGE_BOTTOM + 10, display: "flex", flexDirection: "column" }}>
        <div style={{ ...bodyStyle(58, 800), lineHeight: 1.12, opacity: ramp(frame, 8, 12), translate: `0px ${interpolate(ramp(frame, 8, 12), [0, 1], [30, 0])}px`, textShadow: "0 6px 20px rgba(0,0,0,0.5)" }}>
          {scene.label}
        </div>
        {scene.source ? <div style={{ ...bodyStyle(26, 700), color: t.light, opacity: 0.8 * ramp(frame, 14, 10), marginTop: 16, letterSpacing: "0.04em" }}>{scene.source}</div> : null}
        {/* Lower block: people, tags or chart. Sits under the label when the
            scene has no background image (so the drawn backdrop fills below),
            at the bottom of the stage when it has one. */}
        <div style={{ marginTop: scene.background ? "auto" : 60, ...(scene.dots && !scene.background ? { flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", marginTop: 0 } : {}) }}>
        {scene.people ? (
          <div style={{ display: "flex", gap: 18 }}>
            {scene.people.map((p, i) => {
              const k = pop(frame, fps, lowerAt + i * 5, 15);
              return (
                <div
                  key={i}
                  style={{
                    ...panelStyle(t),
                    flex: 1,
                    padding: "20px 18px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                    gap: 10,
                    opacity: interpolate(k, [0, 0.3], [0, 1], clamp),
                    translate: `0px ${interpolate(k, [0, 1], [50, 0])}px`,
                    border: p.highlight ? `3px solid ${t.accent}` : panelStyle(t).border,
                  }}
                >
                  <LineIcon kind={scene.peopleIcon ?? "person"} size={64} color={p.highlight ? t.accent : t.light} progress={ramp(frame, lowerAt + i * 5 + 4, 20)} />
                  <div style={{ ...bodyStyle(32, 800), lineHeight: 1.1 }}>{p.name}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 32 }}>
                    {p.flag ? <Flag path={p.flag} height={24} /> : null}
                    {p.role ? <div style={{ ...bodyStyle(22, 700), color: t.light, opacity: 0.85 }}>{p.role}</div> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
        {scene.tags ? (
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            {scene.tags.map((tag, i) => {
              const k = pop(frame, fps, lowerAt + i * 6, 15);
              return (
                <div
                  key={i}
                  style={{
                    ...panelStyle(t),
                    flex: 1,
                    padding: "26px 24px",
                    ...bodyStyle(40, 800),
                    textAlign: "center",
                    opacity: Math.max(0.25 * ramp(frame, 6, 12), interpolate(k, [0, 0.3], [0, 1], clamp)),
                    translate: `0px ${interpolate(k, [0, 1], [20, 0])}px`,
                  }}
                >
                  {tag}
                </div>
              );
            })}
          </div>
        ) : null}
        {scene.dots ? (
          // All lit dots appear together (no fill-up), so no frame shows a
          // share other than the reported one.
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, opacity: ramp(frame, lowerAt, 10), scale: String(interpolate(pop(frame, fps, lowerAt, 15), [0, 1], [0.94, 1])) }}>
            <DotGrid
              count={scene.dots.count}
              cols={scene.dots.cols ?? 10}
              size={Math.floor((940 / (scene.dots.cols ?? 10)) * 0.72)}
              gap={Math.floor((940 / (scene.dots.cols ?? 10)) * 0.28)}
              progress={scene.dots.lit / scene.dots.count}
              color={tone}
            />
            {scene.dots.label ? <div style={{ ...bodyStyle(28, 700), color: t.light, opacity: 0.9, letterSpacing: "0.04em" }}>{scene.dots.label}</div> : null}
          </div>
        ) : null}
        {scene.chart ? (
          <div style={{ ...panelStyle(t), padding: "26px 30px", opacity: Math.max(0.3 * ramp(frame, 6, 12), ramp(frame, lowerAt, 10)) }}>
            {scene.chart.caption ? <div style={{ ...bodyStyle(26, 700), color: t.light, marginBottom: 14 }}>{scene.chart.caption}</div> : null}
            <Sparkline points={scene.chart.points} width={876} height={220} progress={ramp(frame, lowerAt, 40)} color={tone} />
            {scene.chart.labels ? (
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, ...bodyStyle(24, 700), color: t.light, opacity: 0.8 }}>
                <span>{scene.chart.labels[0]}</span>
                <span>{scene.chart.labels[1]}</span>
              </div>
            ) : null}
          </div>
        ) : null}
        </div>
      </div>
      {scene.background?.label ? <ImageLabel text={scene.background.label} style={{ right: SIDE, top: STAGE_TOP + 24 }} opacity={ramp(frame, 10, 10)} /> : null}
    </AbsoluteFill>
  );
};
