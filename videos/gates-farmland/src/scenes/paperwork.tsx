// Lines 5-6 (register: DIAGRAM, light paper): a warranty deed whose grantee
// is a trust, then the org chart from Cascade Investment down to its LLCs.

import React from "react";
import { AbsoluteFill } from "remotion";
import { DrawPath, MonoTag, SerifLabel } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { C, FONT, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { T, pre } from "../timeline";
import { Backdrop, type SceneProps } from "./common";

const INK = C.inkOnLight;

/**
 * A line-art warranty deed, 640x840, drawn on from `at`. Generic boilerplate,
 * no real parcel or seller; the grantee is the Gates-linked trust that bought
 * North Dakota land in 2021 (Agweek, Jun 9, 2022). `strikeAt` rings the
 * grantee field in coral; `sealAt` stamps the recorder's seal.
 */
export const Deed: React.FC<{ t: number; at: number; strikeAt: number; sealAt?: number; scale?: number }> = ({ t, at, strikeAt, sealAt, scale = 1 }) => {
  const W = 640;
  const H = 840;
  const ink = (k: number) => ramp(t, at + 0.25 + k * 0.035, 0.25);
  const body = [
    "THIS DEED is made by the Grantor named below, who, for",
    "good and valuable consideration, grants, bargains, sells",
    "and conveys to the Grantee named below the real property",
    "described in Exhibit A, with all improvements and rights.",
  ];
  const tail = [
    "TO HAVE AND TO HOLD the property unto the Grantee and its",
    "successors forever. The Grantor warrants title to the property",
    "against the lawful claims of all persons.",
  ];
  const sealK = ramp(t, sealAt ?? at + 0.8, 0.35, easeOutQuart);
  const ring = ramp(t, strikeAt, 0.45);
  return (
    <svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`} style={{ overflow: "visible" }}>
      <DrawPath d={`M 0 0 H ${W} V ${H} H 0 Z`} t={t} at={at} dur={0.5} stroke={INK} width={3} fill="#FFFFFF" fillAt={at} />
      <DrawPath d={`M 22 22 H ${W - 22} V ${H - 22} H 22 Z`} t={t} at={at + 0.1} dur={0.5} stroke="#BDBDBD" width={1.5} />
      <text x={W / 2} y={92} textAnchor="middle" fontFamily={FONT.grotesk} fontWeight={800} fontSize={44} letterSpacing={6} fill={INK} opacity={ink(0)}>
        WARRANTY DEED
      </text>
      <text x={W / 2} y={124} textAnchor="middle" fontFamily={FONT.mono} fontSize={15} letterSpacing={3} fill="#8A8A8A" opacity={ink(1)}>
        FILED FOR RECORD · OFFICE OF THE COUNTY RECORDER
      </text>
      <line x1={60} x2={W - 60} y1={142} y2={142} stroke="#D0D0D0" strokeWidth={1.5} opacity={ink(1)} />
      {body.map((line, i) => (
        <text key={i} x={60} y={180 + i * 26} fontFamily={FONT.serif} fontSize={17.5} fill="#7E7E7E" opacity={ink(2 + i)}>
          {line}
        </text>
      ))}
      {[
        ["GRANTOR", "[seller of record]", 312],
        ["GRANTEE", "RED RIVER TRUST", 392],
        ["PROPERTY", "Farmland, ± 2,100 acres · Exhibit A", 472],
      ].map(([label, value, y], i) => {
        const g = label === "GRANTEE";
        return (
          <g key={label as string} opacity={ink(6 + i)}>
            <text x={60} y={(y as number) - 26} fontFamily={FONT.mono} fontWeight={500} fontSize={16} letterSpacing={3} fill="#8A8A8A">
              {label}
            </text>
            <rect x={60} y={(y as number) - 16} width={W - 120} height={46} fill={g ? "#FBFBFB" : "none"} stroke={g ? INK : "#C9C9C9"} strokeWidth={g ? 2.5 : 1.5} />
            <text
              x={76}
              y={(y as number) + 15}
              fontFamily={g ? FONT.mono : FONT.serif}
              fontStyle={label === "GRANTOR" ? "italic" : "normal"}
              fontWeight={g ? 500 : 400}
              fontSize={g ? 22 : 19}
              letterSpacing={g ? 2 : 0}
              fill={g ? "#222" : "#6A6A6A"}
            >
              {value}
            </text>
          </g>
        );
      })}
      {/* coral ring around the grantee: the owner of record is a trust */}
      <rect x={52} y={368} width={W - 104} height={62} fill="none" stroke={C.coral} strokeWidth={5} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - ring} />
      {tail.map((line, i) => (
        <text key={i} x={60} y={556 + i * 26} fontFamily={FONT.serif} fontSize={17.5} fill="#7E7E7E" opacity={ink(9 + i)}>
          {line}
        </text>
      ))}
      {/* signature + date lines */}
      <line x1={330} x2={W - 60} y1={730} y2={730} stroke="#9A9A9A" strokeWidth={1.5} opacity={ink(12)} />
      <DrawPath d="M 345 722 C 380 690, 400 735, 430 708 S 500 728, 560 700" t={t} at={at + 0.75} dur={0.5} stroke="#6A6A6A" width={2.5} />
      <text x={330} y={754} fontFamily={FONT.mono} fontSize={14} letterSpacing={2} fill="#9A9A9A" opacity={ink(12)}>
        GRANTOR
      </text>
      <text x={330} y={790} fontFamily={FONT.mono} fontSize={14} letterSpacing={2} fill="#9A9A9A" opacity={ink(13)}>
        RECORDED: NOV 2021
      </text>
      {/* the recorder's seal */}
      <g transform={`translate(150 730) scale(${0.6 + 0.4 * sealK}) rotate(-12)`} opacity={sealK}>
        <circle r={74} fill="none" stroke={INK} strokeWidth={3} />
        <circle r={62} fill="none" stroke={INK} strokeWidth={1.5} strokeDasharray="4 4" />
        <circle r={36} fill="none" stroke={INK} strokeWidth={2} />
        <defs>
          <path id="sealArc" d="M -50 0 A 50 50 0 1 1 50 0 A 50 50 0 1 1 -50 0" />
        </defs>
        <text fontFamily={FONT.mono} fontWeight={500} fontSize={12} letterSpacing={3.2} fill={INK}>
          <textPath href="#sealArc">COUNTY RECORDER · OFFICIAL SEAL ·</textPath>
        </text>
        <path d="M 0 -22 L 6 -7 L 22 -7 L 9 3 L 14 19 L 0 9 L -14 19 L -9 3 L -22 -7 L -6 -7 Z" fill="none" stroke={INK} strokeWidth={2} />
      </g>
    </svg>
  );
};

export const DeedScene: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const strikeAt = T.w(5, "his") - 0.05;
  const push = ramp(time, s0, 2.4);
  return (
    <AbsoluteFill>
      <Backdrop mode="light" t={t} layout={2} />
      <div style={{ position: "absolute", left: 220, top: 260, transform: `perspective(1600px) rotateX(${10 - 4 * push}deg) rotateZ(-2deg) scale(${1 + 0.04 * push})`, transformOrigin: "50% 60%", filter: "drop-shadow(0 24px 30px rgba(0,0,0,0.12))" }}>
        <Deed t={time} at={pre(s0)} strikeAt={strikeAt} sealAt={T.w(5, "is")} />
      </div>
      <SerifLabel text="Grantee: a Gates-linked trust" x={540} y={1180} t={time} at={strikeAt + 0.25} size={50} color={C.coral} italic shadow={false} />
      <SourceLine text="Example: North Dakota purchase, Agweek, Jun 9, 2022" y={1220} align="center" t={time} at={strikeAt + 0.4} light />
    </AbsoluteFill>
  );
};

const LLCS = ["100C LLC", "RED RIVER TRUST", "ANGELINA AGRICULTURE", "LEMMON HOLDINGS", "FESTIVAL RANCH NORTH LLC"];

export const OrgScene: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const topAt = T.w(6, "Cascade") - 0.1;
  const subAt = T.w(6, "private");
  const branchAt = T.w(6, "through") - 0.1;
  const boxesAt = T.w(6, "dozens");
  const countAt = T.w(6, "companies");
  const cols = [205, 540, 875];
  const busY = 690;
  const boxW = 300;
  const boxH = 92;
  const rowY = (r: number) => 760 + r * 122;
  const top = ramp(time, pre(s0), 0.5, easeOutQuart);
  const named = ramp(time, topAt, 0.4);
  return (
    <AbsoluteFill>
      <Backdrop mode="light" t={t + 2} layout={2} />
      {/* Bill Gates -> Cascade */}
      <MonoTag text="BILL GATES" x={540} y={300} align="center" t={time} at={pre(s0)} size={28} color="#5A5A5A" />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <DrawPath d="M 540 325 V 400" t={time} at={pre(s0) + 0.2} dur={0.4} stroke={INK} width={3} />
        <DrawPath d={`M 540 560 V ${busY}`} t={time} at={branchAt} dur={0.35} stroke={INK} width={3} />
        <DrawPath d={`M 540 ${busY} H ${cols[0]}`} t={time} at={branchAt + 0.3} dur={0.4} stroke={INK} width={3} />
        <DrawPath d={`M 540 ${busY} H ${cols[2]}`} t={time} at={branchAt + 0.3} dur={0.4} stroke={INK} width={3} />
        {cols.map((x, c) => (
          <DrawPath key={c} d={`M ${x} ${busY} V ${rowY(3)}`} t={time} at={branchAt + 0.6} dur={0.9} stroke={INK} width={3} />
        ))}
      </svg>
      <div
        style={{
          position: "absolute",
          left: 540,
          top: 480,
          transform: `translate(-50%, -50%) scale(${0.92 + 0.08 * top})`,
          opacity: top,
          background: "#FFFFFF",
          border: `${3 + 2 * named}px solid ${named > 0.5 ? C.coral : INK}`,
          padding: "26px 44px 24px",
          textAlign: "center",
          boxShadow: "0 18px 40px rgba(0,0,0,0.08)",
        }}
      >
        <div style={{ fontFamily: FONT.serif, fontWeight: 600, fontSize: 64, color: "#222", whiteSpace: "nowrap" }}>Cascade Investment</div>
        <div style={{ fontFamily: FONT.mono, fontWeight: 500, fontSize: 22, letterSpacing: 3, color: "#7A7A7A", marginTop: 8, opacity: ramp(time, subAt, 0.4) }}>PRIVATE INVESTMENT FIRM</div>
      </div>
      {Array.from({ length: 12 }).map((_, i) => {
        const c = i % 3;
        const r = Math.floor(i / 3);
        const a = ramp(time, boxesAt + i * 0.07, 0.35, easeOutQuart);
        const name = LLCS[i];
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cols[c] - boxW / 2,
              top: rowY(r) - boxH / 2 + (1 - a) * 16,
              width: boxW,
              height: boxH,
              opacity: a,
              background: name ? "#FFFFFF" : C.light,
              border: name ? `2.5px solid ${INK}` : "2.5px dashed #ABABAB",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              fontFamily: FONT.mono,
              fontWeight: 500,
              fontSize: name && name.length > 18 ? 19 : 22,
              letterSpacing: 1.5,
              color: "#333",
              padding: "0 10px",
              lineHeight: 1.25,
            }}
          >
            {name ?? "LLC ···"}
          </div>
        );
      })}
      <SerifLabel text={<>at least <b style={{ color: C.coral }}>22</b> LLCs</>} x={540} y={1240} t={time} at={countAt} size={58} color="#222" shadow={false} />
      <SourceLine text="NBC News, Jun 8, 2021; public records" y={1268} align="center" t={time} at={countAt + 0.3} light />
    </AbsoluteFill>
  );
};
