// Lines 1-3 (cold open, 3D): a stack of line-art gold bars. "Gold fell seven
// percent": the stack dulls and the −7% tag drops in. "China's central bank
// made its biggest purchase in three years": 26 bright bars (1 bar = 1 t)
// rain onto the stack while +26 t counts up. "Why buy while it's falling?":
// the hook title; "Rewind to 2022": the date stamp, then the cut to the map.

import React from "react";
import { AbsoluteFill } from "remotion";
import { BigStat, MonoTag, SerifLabel, countUp } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { Stage, orbitRig } from "../../../vox-kit/three/Stage";
import { GoldBars3D } from "../../../vox-kit/three/GoldBars3D";
import { T } from "../timeline";
import { Backdrop, STACK, mixHex, type SceneProps } from "./common";

const BASE = 18;
const ADD = 26;

export const Open: React.FC<SceneProps> = ({ time, s0, s1 }) => {
  const t = time - s0;
  const fellAt = T.w(1, "fell");
  const l2 = T.line(2).t0;
  const chinaAt = T.w(2, "China's");
  const dropFrom = T.w(2, "made");
  const dropTo = T.wEnd(2, "years");
  const l3 = T.line(3).t0;
  const rewindAt = T.w(3, "Rewind");

  // camera: slow orbit and push; lifts a little for the title
  const yaw = -32 + 22 * ramp(time, 0, s1, (x) => x);
  const dist = 22.5 - 2.5 * ramp(time, 0, l3, easeInOutCubic) + 1.5 * ramp(time, l3, 1.5, easeInOutCubic);
  const rig = orbitRig([0, 0.45 + 0.25 * ramp(time, l3, 1.5, easeInOutCubic), 0], dist, 28 + 4 * ramp(time, l3, 1.5, easeInOutCubic), yaw, 24);

  const dull = ramp(time, fellAt, 0.8, easeInOutCubic);
  const added = ADD * ramp(time, dropFrom, dropTo - dropFrom + 0.2, (x) => x);
  const l1Out = l2 - 0.15;
  const l2Out = l3 - 0.1;

  const titleWords = ["Gold", "crashed.", "China", "kept", "buying."];
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={0} />
      <Stage rig={rig}>
        <GoldBars3D count={BASE} max={BASE} layout={STACK} fill={mixHex(C.goldHot, "#7A6324", dull * 0.8)} />
        <GoldBars3D count={added} max={ADD} skip={BASE} layout={STACK} fill={C.goldHot} drop={1.3} />
      </Stage>

      {/* L1 */}
      <SerifLabel text="Gold, October 2026" x={540} y={310} t={time} at={-1} out={l1Out} size={64} weight={600} />
      <BigStat value="−7%" sub="SPOT PRICE OVER THE MONTH" x={540} y={490} t={time} at={fellAt - 0.15} out={l1Out} size={190} color={C.white} />
      <SourceLine text="Reuters via Kitco News, Nov 5, 2026" y={1280} align="center" t={time} at={fellAt + 0.3} out={l1Out} />

      {/* L2 */}
      <SerifLabel text="People’s Bank of China" x={540} y={320} t={time} at={chinaAt - 0.1} out={l2Out} size={64} weight={600} />
      <BigStat
        value={`+${countUp(time, dropFrom, dropTo - dropFrom, ADD)}`}
        unit="tonnes"
        sub="OCT 2026 · MOST IN A MONTH SINCE OCT 2023"
        x={540}
        y={490}
        t={time}
        at={dropFrom - 0.1}
        out={l2Out}
        size={170}
        color={C.goldHot}
      />
      <MonoTag text="1 BAR = 1 TONNE" x={540} y={1240} align="center" t={time} at={dropFrom + 0.3} out={l2Out} size={22} color={C.greyText} />
      <SourceLine text="World Gold Council, China market update, Nov 17, 2026" y={1280} align="center" t={time} at={dropFrom + 0.5} out={l2Out} />

      {/* L3: hook title */}
      <div style={{ position: "absolute", left: 80, right: 80, top: 250, fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 104, lineHeight: 1.04, letterSpacing: -2.5, color: C.white }}>
        {titleWords.map((w, i) => {
          const a = ramp(time, l3 - 0.1 + i * 0.1, 0.35, easeOutQuart);
          return (
            <span key={i} style={{ opacity: a, display: "inline-block", transform: `translateY(${(1 - a) * 22}px)`, marginRight: 26, color: i >= 2 ? C.goldHot : undefined }}>
              {w}
              {i === 1 ? <br /> : null}
            </span>
          );
        })}
      </div>
      <MonoTag text="◀◀ REWIND TO 2022" x={88} y={560} t={time} at={rewindAt - 0.05} size={34} color={C.white} boxed cps={30} />
    </AbsoluteFill>
  );
};
