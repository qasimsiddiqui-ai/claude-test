// The whole short: scenes in Sequences (so each 3D canvas only exists while
// its scene is on screen), with captions, swooshes, the logo bug and the end
// fade layered on top. All timing comes from src/timeline.ts.

import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { useKitFonts } from "../../vox-kit/fonts";
import { Captions, buildCaptionChunks } from "../../vox-kit/Captions";
import { LogoBug } from "../../vox-kit/LogoBug";
import { Swoosh } from "../../vox-kit/LineArt";
import { ACT_TIMES, FPS, SCENES, T, type SceneId } from "./timeline";
import type { SceneProps } from "./scenes/common";
import { MapClaim } from "./scenes/MapClaim";
import { CardA, CardD, CardE, CardH, Hook, QuoteF, QuoteG } from "./scenes/cards";
import { DeedScene, OrgScene } from "./scenes/paperwork";
import { MapHoldings } from "./scenes/MapHoldings";
import { FieldScene } from "./scenes/Field";
import { Hedge } from "./scenes/Hedge";
import { Outro, WaScene } from "./scenes/MapEnd";
import { CAPTION_OVERRIDES } from "./captions";

const COMPONENTS: Record<SceneId, React.FC<SceneProps>> = {
  hook: Hook,
  cardA: CardA,
  mapClaim: MapClaim,
  deed: DeedScene,
  org: OrgScene,
  mapHoldings: MapHoldings,
  cardD: CardD,
  parcel: FieldScene,
  cardE: CardE,
  lease: FieldScene,
  quoteF: QuoteF,
  hedge: Hedge,
  cardH: CardH,
  wa: WaScene,
  quoteG: QuoteG,
  outro: Outro,
};

const LIGHT: SceneId[] = ["deed", "org", "quoteF", "quoteG"];

const chunks = buildCaptionChunks(T, CAPTION_OVERRIDES);

export const Main: React.FC = () => {
  useKitFonts();
  const frame = useCurrentFrame();
  const time = frame / FPS;
  const current = SCENES.find((s) => time >= s.t0 && time < s.t1) ?? SCENES[SCENES.length - 1];
  const endBlack = T.line(21).t1 + 0.5;
  return (
    <AbsoluteFill style={{ backgroundColor: "#2D2D2D" }}>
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
        <Swoosh key={a} t={time} at={a} y={250} />
      ))}
      <Captions chunks={chunks} time={time} hidden={[[endBlack, T.total + 1]]} />
      {time < endBlack ? <LogoBug light={LIGHT.includes(current.id)} /> : null}
    </AbsoluteFill>
  );
};
