// The whole short: scenes in Sequences (so each 3D canvas only exists while
// its scene is on screen), with captions, act swooshes and the logo bug on top.
// All timing comes from src/timeline.ts.

import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { useKitFonts } from "../../vox-kit/fonts";
import { Captions, buildCaptionChunks } from "../../vox-kit/Captions";
import { LogoBug } from "../../vox-kit/LogoBug";
import { Swoosh } from "../../vox-kit/LineArt";
import { C } from "../../vox-kit/tokens";
import { ACT_TIMES, FPS, SCENES, SOURCES_AT, T, type SceneId } from "./timeline";
import { CAPTION_OVERRIDES } from "./captions";
import type { SceneProps } from "./scenes/common";
import { Open } from "./scenes/Open";
import { Abroad, Freeze } from "./scenes/Freeze";
import { CbBars, Price, Stairs } from "./scenes/Charts";
import { End, StackScene } from "./scenes/Stack";
import { Buyers } from "./scenes/Buyers";
import { Reserves, Sources } from "./scenes/Reserves";

const COMPONENTS: Record<SceneId, React.FC<SceneProps>> = {
  open: Open,
  freeze: Freeze,
  abroad: Abroad,
  cbBars: CbBars,
  price: Price,
  stairs: Stairs,
  stack: StackScene,
  buyers: Buyers,
  ecb: Reserves,
  end: End,
  sources: Sources,
};

const chunks = buildCaptionChunks(T, CAPTION_OVERRIDES);

export const Main: React.FC = () => {
  useKitFonts();
  const frame = useCurrentFrame();
  const time = frame / FPS;
  return (
    <AbsoluteFill style={{ backgroundColor: C.paper }}>
      {SCENES.map((s) => {
        const Comp = COMPONENTS[s.id];
        const from = T.f(s.t0);
        const dur = Math.max(1, T.f(s.t1) - from);
        return (
          <Sequence key={s.id} from={from} durationInFrames={dur} layout="none">
            <Comp time={time} s0={s.t0} s1={s.t1} />
          </Sequence>
        );
      })}
      {ACT_TIMES.map((a) => (
        <Swoosh key={a} t={time} at={a} y={150} colorA={C.goldHot} colorB={C.white} />
      ))}
      <Captions chunks={chunks} time={time} y={1405} hidden={[[SOURCES_AT, T.total + 1]]} />
      {time < SOURCES_AT ? <LogoBug /> : null}
    </AbsoluteFill>
  );
};
