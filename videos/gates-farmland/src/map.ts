// Shared map data for the Gates scenes: geometry helper, the five states the
// sources name (and only those are ever filled), and their 2021 acreages.

import { makeMapGeom } from "../../vox-kit/three/USMap3D";

export const GEOM = makeMapGeom(0.01);

export const ST = { LA: "22", AR: "05", NE: "31", ND: "38", WA: "53" } as const;

/** 2021 acreages (GeekWire / The Land Report, Jan 2021). */
export const ACRES_2021 = { LA: "69,071", AR: "47,927", NE: "20,588" } as const;

export const BASE_FILL = "#3A3A3A";
export const BASE_H = 0.07;

/** Blend two #rrggbb colours. */
export const mixHex = (a: string, b: string, k: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.max(0, Math.min(1, k))).toString(16).padStart(2, "0")).join("");
};
