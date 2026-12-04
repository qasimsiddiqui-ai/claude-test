// The objects block: 1-3 stacks of line-art objects built from the numbers,
// each filling as its figure is said, the written figure counting with it.

import React from "react";
import { paperStyle as pp } from "@studio/formats";
import { accentOf, appear, F, inOut, progress, SourceLine, Tag, toneOf, useScene } from "../kit";
import { fitDistance, orbitRig, project, Stage, type Vec3 } from "../three/Stage";
import { Objects3D, stackSize } from "../three/Objects3D";

type Of<T extends pp.PaperScene["type"]> = pp.PaperSceneOf<T>;

const TILT = 26;
const FOV = 24;

export const ObjectsBlock: React.FC<{ scene: Of<"objects"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const wide = L.size === "16:9";
  // Several stacks in a tall frame grow up rather than out, so they fill the frame's height.
  const narrow = L.size === "9:16" && scene.stacks.length > 1;
  const stacks = scene.stacks.map((s, i) => {
    const n = Math.max(1, Math.ceil(s.value / scene.per));
    const at = sched.beats[`stack:${i}`]!;
    const end = sched.beats[`stackEnd:${i}`]!;
    return { ...s, n, at, end, k: progress(c.frame, at, end, inOut), size: stackSize(n, scene.object, narrow) };
  });
  const gap = 1.1;
  const totalW = stacks.reduce((w, s) => w + s.size[0], 0) + gap * (stacks.length - 1);
  const maxH = Math.max(...stacks.map((s) => s.size[1]));
  const maxD = Math.max(...stacks.map((s) => s.size[2]));
  let x = -totalW / 2;
  const placed = stacks.map((s) => {
    const p: Vec3 = [x + s.size[0] / 2, 0, 0];
    x += s.size[0] + gap;
    return { ...s, pos: p };
  });
  const pose = pp.poseAt(sched.camera, c.frame, fps);
  const aspect = L.width / L.height;
  // The stacks fill the visual box: 16:9 leaves the left third for the labels of a single stack.
  const box = wide && stacks.length === 1 ? { w: 0.55, cx: 0.66 } : { w: 0.86, cx: 0.5 };
  const extent = Math.max(totalW + 0.6, (maxH + maxD) * 0.9);
  const dist = fitDistance(extent, (maxH + maxD) * 1.15, FOV, aspect * box.w, 40, wide ? 0.78 : L.size === "1:1" ? 0.7 : 0.9) / pose.zoom;
  const vh = 2 * dist * Math.tan((FOV / 2) * (Math.PI / 180));
  const vw = vh * aspect;
  // Shift the target so the stacks sit in their box (and below the labels in tall frames).
  const dx = (0.5 - box.cx) * vw;
  // Deep stacks (narrow) run down the picture: lift them clear of the key and source line under them.
  const dy = L.size === "9:16" ? vh * (narrow ? -0.015 : 0.03) : L.size === "1:1" ? vh * 0.06 : 0;
  const yaw = 24 + pose.yaw;
  const yr = (yaw * Math.PI) / 180;
  const target: Vec3 = [dx * Math.cos(yr), maxH * 0.45 + dy, -dx * Math.sin(yr)];
  const rig = orbitRig(target, dist, TILT, yaw, FOV);
  const accent = c.mode === "dark" ? accentOf(c).hot : accentOf(c).base;
  // Decimals of the reported figures, so a count-up never shows more digits than the figure it ends on.
  const dec = scene.format?.decimals ?? pp.decimalsFor([...scene.stacks.map((s) => s.value), scene.per]);
  const fmt = (v: number) => pp.formatValue(v, scene.format, dec);
  const per = scene.perLabel ?? `1 ${scene.object.replace("-", " ").toUpperCase()} = ${fmt(scene.per)}${scene.unit ? ` ${scene.unit}` : ""}`.toUpperCase();
  return (
    <>
      <Stage rig={rig}>
        {placed.map((s, i) => {
          const fill = scene.object === "gold-bar" && !s.tone ? accentOf(c).base : toneOf(c, s.tone);
          // The full stack waits as a faint outline from the cut, then fills as its figure is said.
          const wait = s.estimate ? 0 : 0.45 * (1 - s.k) * appear(c, sched.start, 0.6);
          return (
            <group key={i}>
              {wait > 0.01 ? <Objects3D kind={scene.object} count={s.n} max={s.n} position={s.pos} fill={fill} edge={c.mode === "dark" ? "#FFFFFF" : "#4A4A4A"} ghost opacity={wait} narrow={narrow} /> : null}
              <Objects3D kind={scene.object} count={s.n * s.k} max={s.n} position={s.pos} fill={fill} edge={c.mode === "dark" ? "#FFFFFF" : "#4A4A4A"} ghost={s.estimate} drop={0.9 + maxH * 0.3} narrow={narrow} />
            </group>
          );
        })}
      </Stage>
      {placed.map((s, i) => {
        const top = project(rig, [s.pos[0], s.size[1] * Math.max(0.15, s.k) + 0.05, 0], L.width, L.height);
        // The label is up from the cut; the figure comes in as the stack starts.
        const a = appear(c, Math.min(s.at, sched.start + Math.round(fps * 0.1) * (i + 1)), 0.5);
        const va = appear(c, s.at, 0.3);
        if (a <= 0) return null;
        const lf = s.label ? pp.fit(s.label, R.objects.label) : null;
        const value = s.k >= 1 && s.text ? s.text : `${fmt(s.value * s.k)}${scene.unit ? ` ${scene.unit}` : ""}`;
        const vf = pp.fit(s.text ?? `${fmt(s.value)}${scene.unit ? ` ${scene.unit}` : ""}`, R.objects.value);
        const single = wide && stacks.length === 1;
        const w = stacks.length === 1 ? L.stage.w : Math.min(600, L.stage.w / stacks.length + 40);
        const pos: React.CSSProperties = single
          ? { left: 160, top: L.stage.y + L.stage.h * 0.3, width: 620 }
          : { left: stacks.length === 1 ? L.stage.x : Math.max(L.safe.x, Math.min(L.safe.x + L.safe.w - w, top.x - w / 2)), width: w, top: L.stage.y + (L.size === "9:16" ? 40 : 0), textAlign: "center" };
        return (
          <div key={i} style={{ position: "absolute", ...pos, opacity: a }}>
            {lf ? <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: lf.size, lineHeight: 1.1, color: c.ink.head }}>{s.label}</div> : null}
            <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: vf.size, lineHeight: 1.05, letterSpacing: -vf.size * 0.03, color: s.estimate ? c.ink.head : accent, fontVariantNumeric: "tabular-nums", marginTop: 6, opacity: va }}>{value}</div>
            {s.sub ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: R.objects.sub.max, letterSpacing: 2.5, color: c.ink.grey, marginTop: 10 }}>{s.sub.toUpperCase()}</div> : null}
            {s.estimate ? (
              <div style={{ display: "flex", justifyContent: single ? "flex-start" : "center", marginTop: 12 }}>
                <Tag text="ESTIMATE" at={s.at + Math.round(fps * 0.4)} />
              </div>
            ) : null}
          </div>
        );
      })}
      <div style={{ position: "absolute", left: 0, width: L.width, top: L.stage.y + L.stage.h - (wide ? 90 : 110), textAlign: "center", fontFamily: F.mono, fontWeight: 500, fontSize: R.objects.per.max, letterSpacing: 3, color: c.ink.grey, opacity: appear(c, sched.beats.per!, 0.5) }}>{per}</div>
      <SourceLine text={scene.source} at={sched.beats.per!} style={{ position: "absolute", left: L.body.x, top: L.stage.y + L.stage.h - 40, textAlign: wide ? "left" : "center" }} width={L.body.w} />
    </>
  );
};
