// Line-art crop icons (white strokes), drawn on as each crop is named.

import React from "react";
import { DrawPath } from "../../../vox-kit/LineArt";
import { C, FONT, easeOutQuart, ramp } from "../../../vox-kit/tokens";

const PATHS: Record<string, string[]> = {
  soybeans: [
    "M 20 80 C 18 50, 40 22, 72 18 C 84 17, 86 28, 78 34 C 70 40, 74 52, 64 58 C 54 64, 58 76, 46 82 C 36 88, 22 92, 20 80 Z",
    "M 52 34 C 58 36, 60 42, 56 46",
    "M 44 52 C 50 54, 52 60, 48 64",
    "M 20 80 C 12 88, 8 94, 6 100",
  ],
  rice: [
    "M 30 100 C 34 70, 44 44, 70 14",
    "M 46 56 C 36 52, 32 44, 34 36 C 42 38, 48 46, 46 56 Z",
    "M 54 42 C 46 34, 46 26, 50 20 C 56 26, 58 34, 54 42 Z",
    "M 50 52 C 58 46, 66 46, 72 50 C 66 56, 58 58, 50 52 Z",
    "M 60 34 C 66 26, 74 24, 80 26 C 76 32, 68 36, 60 34 Z",
    "M 40 72 C 48 66, 58 66, 62 70 C 56 76, 46 78, 40 72 Z",
  ],
  potatoes: [
    "M 18 62 C 14 40, 34 22, 58 24 C 82 26, 94 42, 90 62 C 86 82, 64 92, 44 88 C 26 84, 20 76, 18 62 Z",
    "M 40 46 l 4 2",
    "M 64 40 l 3 3",
    "M 70 66 l 4 -1",
    "M 46 70 l 3 3",
  ],
};

export const CropIcon: React.FC<{ kind: keyof typeof PATHS; label: string; x: number; y: number; t: number; at: number; out?: number }> = ({ kind, label, x, y, t, at, out }) => {
  const a = ramp(t, at, 0.35, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.35));
  if (a <= 0) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%, -50%) translateY(${(1 - a) * 14}px)`, opacity: a, textAlign: "center" }}>
      <div style={{ width: 150, height: 150, borderRadius: 75, border: "2.5px solid rgba(255,255,255,0.55)", background: "rgba(30,30,30,0.55)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto" }}>
        <svg width={104} height={104} viewBox="0 0 104 104" style={{ overflow: "visible" }}>
          {PATHS[kind].map((d, i) => (
            <DrawPath key={i} d={d} t={t} at={at + i * 0.06} dur={0.55} stroke={C.white} width={3.2} />
          ))}
        </svg>
      </div>
      <div style={{ fontFamily: FONT.serif, fontStyle: "italic", fontSize: 38, color: C.white, marginTop: 10 }}>{label}</div>
    </div>
  );
};
