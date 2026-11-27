import React, { createContext, useContext } from "react";
import { Img, interpolate, useCurrentFrame } from "remotion";
import { clamp, easeInOut } from "../../shared/anim";
import { BODY, DISPLAY } from "../../shared/fonts";
import type { NewsContent, NewsImage } from "./types";
import { parseRuns } from "@studio/video-spec";
import { useAssetSrc } from "../../shared/assets";

// Layout of the 1080x1920 frame for the news format.
//   0-200      platform UI (status bar, search): background only
//   200-250    topic tag row
//   290-1440   stage: each scene's graphics
//   1480-1600  subtitles, nothing else
//   1630-1920  platform UI (caption, buttons): background only
export const W = 1080;
export const H = 1920;
export const TAG_Y = 200;
export const STAGE_TOP = 290;
export const STAGE_BOTTOM = 1440;
export const SUB_CENTER = 1540;
export const SIDE = 70; // horizontal margin

export type Theme = NewsContent["meta"]["theme"];
export const DEFAULT_THEME: Theme = { bg: "#050b18", deep: "#0b1a33", accent: "#3ddc84", accent2: "#ffb547", light: "#e8f0ff" };
export const ThemeCtx = createContext<Theme>(DEFAULT_THEME);
export const useTheme = () => useContext(ThemeCtx);


// A treated photo filling its box: natural (graded) or duotone, with a slow
// push-in over `duration` frames. Cut-outs are drawn whole (contain).
export const Photo: React.FC<{
  image: NewsImage;
  duration: number;
  style?: React.CSSProperties;
  grade?: boolean; // darken edges so type on top reads (default true)
}> = ({ image, duration, style, grade = true }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const src = useAssetSrc();
  const [z0, z1] = image.zoom ?? [1, 1.08];
  const z = interpolate(frame, [0, Math.max(1, duration)], [z0, z1], { ...clamp, easing: easeInOut });
  const treatment = image.treatment ?? "natural";
  const blur = image.blur ? ` blur(${image.blur}px)` : "";
  const imgStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: treatment === "cutout" ? "contain" : "cover",
    objectPosition: image.focus ?? "50% 50%",
    scale: String(z),
    transformOrigin: image.focus ?? "50% 50%",
  };
  if (treatment === "cutout") {
    return (
      <div style={{ position: "absolute", ...style }}>
        <Img src={src(image.src)} style={{ ...imgStyle, filter: "drop-shadow(0 30px 40px rgba(0,0,0,0.55))" }} />
      </div>
    );
  }
  if (treatment === "duotone") {
    // Black maps to theme.deep, white to theme.light.
    return (
      <div style={{ position: "absolute", overflow: "hidden", background: t.light, isolation: "isolate", ...style }}>
        <Img src={src(image.src)} style={{ ...imgStyle, filter: `grayscale(1) contrast(1.2) brightness(0.95)${blur}`, mixBlendMode: "multiply" }} />
        <div style={{ position: "absolute", inset: 0, background: t.deep, mixBlendMode: "lighten" }} />
        {grade ? <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, ${t.bg}99 0%, transparent 30%, transparent 60%, ${t.bg}cc 100%)` }} /> : null}
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", overflow: "hidden", background: t.deep, ...style }}>
      <Img src={src(image.src)} style={{ ...imgStyle, filter: `saturate(0.92) contrast(1.06)${blur}` }} />
      {grade ? (
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, ${t.bg}b3 0%, transparent 28%, transparent 62%, ${t.bg}e6 100%)` }} />
      ) : null}
    </div>
  );
};

// Small honest-use label for an image ("Archive: ...", "Render: ...").
export const ImageLabel: React.FC<{ text: string; style?: React.CSSProperties; opacity?: number }> = ({ text, style, opacity = 1 }) => (
  <div
    style={{
      position: "absolute",
      fontFamily: BODY,
      fontWeight: 600,
      fontSize: 22,
      letterSpacing: "0.04em",
      color: "rgba(255,255,255,0.92)",
      background: "rgba(0,0,0,0.55)",
      padding: "6px 12px",
      borderRadius: 6,
      whiteSpace: "nowrap",
      opacity,
      ...style,
    }}
  >
    {text}
  </div>
);

// Section label with an accent bar.
export const Kicker: React.FC<{ text: string; progress: number; color?: string; style?: React.CSSProperties }> = ({ text, progress, color, style }) => {
  const t = useTheme();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, opacity: interpolate(progress, [0, 0.4], [0, 1], clamp), ...style }}>
      <div style={{ width: interpolate(progress, [0, 1], [0, 46], clamp), height: 8, borderRadius: 4, background: color ?? t.accent }} />
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 32,
          letterSpacing: "0.16em",
          color: color ?? t.accent,
          textTransform: "uppercase",
          translate: `${interpolate(progress, [0, 1], [-20, 0], clamp)}px 0px`,
        }}
      >
        {text}
      </div>
    </div>
  );
};

// Text with *highlight* markup.
export const Rich: React.FC<{ text: string; color?: string }> = ({ text, color }) => {
  const t = useTheme();
  return (
    <>
      {parseRuns(text).map((r, i) => (
        <span key={i} style={r.hl ? { color: color ?? t.accent } : undefined}>
          {r.text}
        </span>
      ))}
    </>
  );
};

// A flag or logo image with a thin frame.
export const Flag: React.FC<{ path: string; height: number; style?: React.CSSProperties }> = ({ path, height, style }) => {
  const src = useAssetSrc();
  return (
  <Img
    src={src(path)}
    style={{
      height,
      width: height * 1.5,
      objectFit: "cover",
      borderRadius: Math.max(3, height * 0.08),
      boxShadow: "0 0 0 2px rgba(255,255,255,0.25), 0 8px 20px rgba(0,0,0,0.35)",
      ...style,
    }}
  />
  );
};

// A logo drawn whole at its own aspect ratio (no crop, no frame, no recolour):
// fixed height, width follows the file.
export const Logo: React.FC<{ path: string; height: number; style?: React.CSSProperties }> = ({ path, height, style }) => {
  const src = useAssetSrc();
  return (
  <Img
    src={src(path)}
    style={{
      height,
      width: "auto",
      objectFit: "contain",
      flexShrink: 0,
      filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.45))",
      ...style,
    }}
  />
  );
};

// Display type: Anton, uppercase. Size is fitted to width per line.
export const DISPLAY_CHAR_EM = 0.47;
export const fitDisplay = (line: string, width: number, max: number) =>
  Math.min(max, Math.floor(width / (Math.max(1, line.replace(/\*/g, "").length) * DISPLAY_CHAR_EM)));

export const displayStyle = (size: number): React.CSSProperties => ({
  fontFamily: DISPLAY,
  fontSize: size,
  lineHeight: 0.98,
  textTransform: "uppercase",
  color: "#fff",
  letterSpacing: "0.01em",
});

export const bodyStyle = (size: number, weight = 600): React.CSSProperties => ({
  fontFamily: BODY,
  fontSize: size,
  fontWeight: weight,
  lineHeight: 1.25,
  color: "#fff",
});

// A dark glass panel.
export const panelStyle = (t: Theme): React.CSSProperties => ({
  background: `linear-gradient(180deg, ${t.deep}e6, ${t.bg}e6)`,
  border: "2px solid rgba(255,255,255,0.10)",
  borderRadius: 28,
  boxShadow: "0 24px 60px rgba(0,0,0,0.45)",
});
