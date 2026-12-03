// Shared pieces for the Gates scenes.

import React from "react";
import { Paper, type PaperMode } from "../../../vox-kit/Paper";
import { USMap3D, type StateStyle } from "../../../vox-kit/three/USMap3D";
import { Stage, type Rig } from "../../../vox-kit/three/Stage";
import { GEOM } from "../map";

export type SceneProps = {
  /** Absolute time (s). */
  time: number;
  /** Scene start (s). */
  s0: number;
  s1: number;
};

export const Backdrop: React.FC<{ mode?: PaperMode; layout?: number; t: number; children?: React.ReactNode }> = ({ mode = "dark", layout = 0, t, children }) => (
  <Paper mode={mode} layout={layout} t={t}>
    {children}
  </Paper>
);

export const MapStage: React.FC<{ rig: Rig; styleOf: (id: string, name: string) => StateStyle; children?: React.ReactNode }> = ({ rig, styleOf, children }) => (
  <Stage rig={rig}>
    <USMap3D geom={GEOM} styleOf={styleOf} />
    {children}
  </Stage>
);
