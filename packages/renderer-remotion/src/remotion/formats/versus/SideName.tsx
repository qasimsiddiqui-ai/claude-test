import React from "react";
import { FONTS, fitSize } from "../../shared/fonts";
import type { Side } from "./types";

// A side's name in its own typeface, sized to fit `width` on one line.
export const SideName: React.FC<{
  side: Side;
  text?: string;
  width: number;
  max: number;
  color?: string;
  style?: React.CSSProperties;
}> = ({ side, text, width, max, color, style }) => {
  const t = (text ?? side.short).toUpperCase();
  const f = FONTS[side.font];
  const size = fitSize(t, width, max, side.font, 0.02);
  return (
    <div
      style={{
        fontFamily: f.family,
        fontWeight: f.weight,
        fontSize: size,
        lineHeight: 1,
        letterSpacing: "0.02em",
        whiteSpace: "nowrap",
        color: color ?? side.colors.secondary,
        ...style,
      }}
    >
      {t}
    </div>
  );
};
