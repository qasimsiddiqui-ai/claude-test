// Map blocks: the tilted, extruded line-art world map and US map. Places light
// up and rise as they are named; labels pin to them; arrows draw between
// countries; the camera pushes, pans or racks from place to place (poseAt on
// the schedule's camera track).

import React, { useMemo } from "react";
import { paperStyle as pp } from "@studio/formats";
import { accentOf, appear, F, lerp, mixHex, progress, SourceLine, toneOf, useScene, type SceneCtx } from "../kit";
import { fitDistance, orbitRig, project, Stage, type Rig, type Vec3 } from "../three/Stage";
import { FatLine } from "../three/lines";
import { makeWorldGeom, WorldMap3D, type CountryStyle } from "../three/WorldMap3D";
import { makeMapGeom, USMap3D, type StateStyle } from "../three/USMap3D";

type Of<T extends pp.PaperScene["type"]> = pp.PaperSceneOf<T>;

const BASE_FILL = "#3B3B3B";
const BASE_FILL_LIGHT = "#E2E2E2";
const TILT = 52;
const FOV = 24;

const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

type Pin = { at3: Vec3; name?: string; sub?: string; beat: number; color: string; lift?: number };

/**
 * Pinned tabs (serif name, mono sub, the tone's edge) above their points.
 * Tabs that would overlap an earlier one move up, with a leader line down to
 * their point, so labels of neighbouring places never cover each other.
 */
const PinLabels: React.FC<{ rig: Rig; pins: Pin[]; titled?: boolean }> = ({ rig, pins, titled = false }) => {
  const c = useScene();
  const { L, R } = c;
  const nameSize = R.map.label.max;
  const subSize = R.map.sub.max;
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const out: React.ReactNode[] = [];
  pins.forEach((pin, i) => {
    if (!pin.name && !pin.sub) return;
    const a = appear(c, pin.beat + Math.round(c.fps * 0.25), 0.4);
    const p = project(rig, pin.at3, L.width, L.height);
    if (a <= 0 || p.behind) return;
    const w = Math.max(pin.name ? pp.textWidth(pin.name, R.map.label.font, nameSize) : 0, pin.sub ? pp.textWidth(pin.sub.toUpperCase(), R.map.sub.font, subSize) : 0) + 44;
    const h = (pin.name ? nameSize * 1.12 : 0) + (pin.sub ? subSize * 1.45 : 0) + 18;
    const x = Math.max(L.safe.x + w / 2, Math.min(L.safe.x + L.safe.w - w / 2, p.x));
    // Above the point, moving up past earlier labels; when that would run into the title, below the point instead.
    const ceiling = (titled ? L.head.y + L.head.h + 30 : L.stage.y) + h;
    const floor = L.stage.y + L.stage.h - 60;
    const clash = (b: number) => placed.find((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 8 && b > q.y - q.h - 8 && b - h < q.y + 8);
    let bottom = p.y - (pin.lift ?? 34);
    for (let guard = 0; guard < 12; guard++) {
      const hit = clash(bottom);
      if (!hit) break;
      bottom = hit.y - hit.h - 12;
    }
    if (bottom < ceiling) {
      let below = p.y + 40 + h;
      for (let guard = 0; guard < 12; guard++) {
        const hit = clash(below);
        if (!hit) break;
        below = hit.y + h + 12;
      }
      bottom = below <= floor ? below : ceiling;
    }
    placed.push({ x, y: bottom, w, h });
    const moved = p.y - bottom > (pin.lift ?? 34) + 4 || bottom > p.y;
    out.push(
      <React.Fragment key={i}>
        {moved ? (
          <svg width={L.width} height={L.height} style={{ position: "absolute", left: 0, top: 0, opacity: a, overflow: "visible" }}>
            <line x1={p.x} y1={p.y} x2={x} y2={bottom > p.y ? bottom - h : bottom} stroke={pin.color} strokeWidth={2.5} />
            <circle cx={p.x} cy={p.y} r={6} fill={pin.color} />
          </svg>
        ) : null}
        <div style={{ position: "absolute", left: x, top: bottom, transform: `translate(-50%, calc(-100% + ${(1 - a) * 12}px))`, opacity: a, whiteSpace: "nowrap" }}>
          <div style={{ display: "inline-block", background: c.mode === "dark" ? "rgba(26,26,26,0.88)" : "rgba(255,255,255,0.94)", padding: "6px 16px 9px", borderLeft: `6px solid ${pin.color}`, boxShadow: "0 8px 24px rgba(0,0,0,0.3)" }}>
            {pin.name ? <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: nameSize, color: c.ink.head, lineHeight: 1.1 }}>{pin.name}</div> : null}
            {pin.sub ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: subSize, letterSpacing: 2, color: pin.color, marginTop: 4 }}>{pin.sub.toUpperCase()}</div> : null}
          </div>
        </div>
      </React.Fragment>,
    );
  });
  return <>{out}</>;
};

/** Where a country's label and arrows attach: its middle, pulled into view for countries much wider than the view (Russia). */
const anchorOf = (place: pp.Place, lon0: number, lat0: number, span: number, latK = 0.3): [number, number] => {
  const [lonMin, latMin, lonMax, latMax] = place.bbox as [number, number, number, number];
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const lon = clamp(clamp(place.x, lon0 - span * 0.32, lon0 + span * 0.32), lonMin + (lonMax - lonMin) * 0.08, lonMax - (lonMax - lonMin) * 0.08);
  const lat = clamp(clamp(place.y, lat0 - span * latK, lat0 + span * latK), latMin + (latMax - latMin) * 0.15, latMax - (latMax - latMin) * 0.15);
  return lon === place.x && lat === place.y ? [place.x, place.y] : [lon, lat];
};

const MapTitle: React.FC<{ title?: string; source?: string }> = ({ title, source }) => {
  const c = useScene();
  const { L, sched } = c;
  const a = appear(c, sched.start, 0.5);
  const tf = title ? pp.fit(title, c.R.map.title) : null;
  return (
    <>
      {tf ? (
        <>
          <div style={{ position: "absolute", left: 0, top: 0, width: L.width, height: L.head.y + L.head.h + 80, background: `linear-gradient(${c.mode === "dark" ? "rgba(45,45,45,0.92)" : "rgba(244,244,244,0.92)"} 55%, rgba(0,0,0,0))`, opacity: a }} />
          <div style={{ position: "absolute", left: L.head.x, top: L.head.y, width: L.head.w, fontFamily: F.grotesk, fontWeight: 700, fontSize: tf.size, lineHeight: 1.1, color: c.ink.head, letterSpacing: -0.5, opacity: a, transform: `translateY(${(1 - a) * 14}px)` }}>{title}</div>
        </>
      ) : null}
      {source ? (
        <SourceLine text={source} at={sched.start} style={{ position: "absolute", left: L.body.x - 12, top: L.body.y + L.body.h - 46, padding: "4px 12px", width: "auto", maxWidth: L.body.w, background: c.mode === "dark" ? "rgba(30,30,30,0.85)" : "rgba(244,244,244,0.9)" }} width={L.body.w} />
      ) : null}
    </>
  );
};

/** How far a place rises at its beat, eased. */
const riseOf = (c: SceneCtx, beat: number | undefined) => progress(c.frame, beat ?? c.sched.start, (beat ?? c.sched.start) + c.fps * 0.8);

// ---------------------------------------------------------------------------
// World

export const WorldBlock: React.FC<{ scene: Of<"world"> }> = ({ scene }) => {
  const c = useScene();
  const { L, sched, fps } = c;
  const [lon0, lat0] = scene.view.center;
  const span = scene.view.span ?? 80;
  // A tall frame sees far less latitude near its top (the map is tilted away): big countries' labels attach nearer the middle.
  const latK = L.height > L.width ? 0.16 : 0.3;
  const scale = 0.1;
  const geom = useMemo(() => makeWorldGeom(lon0, lat0, scale), [lon0, lat0]);
  const countries = (scene.countries ?? []).map((x, i) => ({ ...x, place: pp.findCountry(x.country), beat: sched.beats[`country:${i}`] }));
  const ids = [...new Set(countries.flatMap((x) => (x.place ? [x.place.id] : [])))];
  const flows = (scene.flows ?? []).map((f, i) => ({ ...f, a: pp.findCountry(f.from), b: pp.findCountry(f.to), beat: sched.beats[`flow:${i}`]! }));
  // Geometry only around what the camera can see (and every place it goes to).
  const bbox = useMemo<[number, number, number, number]>(() => {
    const k = Math.max(1, 1 / Math.cos((lat0 * Math.PI) / 180));
    const pts: [number, number][] = [[lon0, lat0], ...countries.flatMap((x) => (x.place ? [[x.place.x, x.place.y] as [number, number]] : []))];
    const lons = pts.map((p) => p[0]);
    const lats = pts.map((p) => p[1]);
    return [Math.min(...lons) - span * 0.9 * k, Math.min(...lats) - span * 0.75, Math.max(...lons) + span * 0.9 * k, Math.max(...lats) + span * 0.75];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lon0, lat0, span, ids.join(",")]);

  const pose = pp.poseAt(sched.camera, c.frame, fps);
  const placeTarget = (f: pp.Focus | null): Vec3 | null => {
    if (!f) return null;
    if (f.lon !== undefined && f.lat !== undefined) return geom.toWorld(f.lon, f.lat, 0);
    const p = f.place ? pp.findCountry(f.place) : null;
    if (!p) return null;
    const [lon, lat] = anchorOf(p, lon0, lat0, span, latK);
    return geom.toWorld(lon, lat, 0);
  };
  const base = geom.toWorld(lon0, lat0, 0);
  const to = placeTarget(pose.place) ?? base;
  const from = pose.from ? (placeTarget(pose.from) ?? base) : base;
  const target = sched.camera.move === "pan" || sched.camera.move === "rack" ? lerp3(from, to, pose.blend) : base;
  const aspect = L.width / L.height;
  const widthWorld = span * Math.cos((lat0 * Math.PI) / 180) * scale;
  const dist = fitDistance(widthWorld, span * 0.62 * scale, FOV, aspect, TILT, 0.95) / pose.zoom;
  // Keep the map's middle a little below the title.
  const shift = (L.head.h / L.height) * dist * 0.18;
  const rig = orbitRig([target[0], target[1], target[2] - shift], dist, TILT, pose.yaw, FOV);
  const maxH = widthWorld * 0.08;
  const dark = c.mode === "dark";
  const baseFill = dark ? BASE_FILL : BASE_FILL_LIGHT;

  const styleOf = (id: string): CountryStyle => {
    const mine = countries.filter((x) => x.place?.id === id);
    const first = mine[0];
    if (!first) return { h: 0.03, fill: baseFill };
    const k = riseOf(c, first.beat);
    const color = toneOf(c, first.tone);
    return {
      h: 0.03 + (first.raise ?? 0.5) * maxH * k,
      fill: mixHex(baseFill, color, k),
      edge: dark ? "#ffffff" : "#4A4A4A",
      edgeOpacity: 0.55 + 0.4 * k,
      edgeWidth: 1.6 + 0.8 * k,
      hatch: first.hatch ? 0.85 * k : 0,
      hatchColor: dark ? "#d8d8d8" : "#ffffff",
    };
  };
  const accent = accentOf(c).hot;
  return (
    <>
      <Stage rig={rig}>
        <WorldMap3D geom={geom} active={ids} styleOf={styleOf} bbox={bbox} base={{ h: 0.03, fill: baseFill, edge: dark ? "#ffffff" : "#5A5A5A", edgeOpacity: dark ? 0.4 : 0.55, edgeWidth: 1.3 }} />
        {flows.map((f, i) => {
          if (!f.a || !f.b) return null;
          const p = progress(c.frame, f.beat, f.beat + fps * 0.9);
          if (p <= 0) return null;
          const [ax, ay] = anchorOf(f.a, lon0, lat0, span, latK);
          const [bx, by] = anchorOf(f.b, lon0, lat0, span, latK);
          const A = geom.toWorld(ax, ay, maxH * 0.6);
          const B = geom.toWorld(bx, by, maxH * 0.6);
          const lift = Math.hypot(B[0] - A[0], B[2] - A[2]) * 0.35;
          const pts: Vec3[] = Array.from({ length: 33 }, (_, k) => {
            const t = k / 32;
            const m = lerp3(A, B, t);
            return [m[0], m[1] + Math.sin(Math.PI * t) * lift, m[2]];
          });
          const color = toneOf(c, f.tone, "accent");
          const n = Math.max(2, Math.ceil(pts.length * p));
          const end = pts[n - 1]!;
          const prev = pts[Math.max(0, n - 3)]!;
          const dir: Vec3 = [end[0] - prev[0], end[1] - prev[1], end[2] - prev[2]];
          const len = Math.hypot(...dir) || 1;
          const u: Vec3 = [dir[0] / len, dir[1] / len, dir[2] / len];
          const side: Vec3 = [-u[2], 0, u[0]];
          const s = widthWorld * 0.025;
          const head: Vec3[] = [
            [end[0] - u[0] * s + side[0] * s * 0.7, end[1] - u[1] * s, end[2] - u[2] * s + side[2] * s * 0.7],
            end,
            [end[0] - u[0] * s - side[0] * s * 0.7, end[1] - u[1] * s, end[2] - u[2] * s - side[2] * s * 0.7],
          ];
          return (
            <group key={i}>
              <FatLine points={pts} color={color} width={6} progress={p} depthTest={false} renderOrder={5} />
              {p > 0.15 ? <FatLine points={head} color={color} width={6} depthTest={false} renderOrder={6} /> : null}
            </group>
          );
        })}
      </Stage>
      <PinLabels
        rig={rig}
        titled={Boolean(scene.title)}
        pins={[
          ...countries.flatMap((x) => {
            if (!x.place) return [];
            const k = riseOf(c, x.beat);
            const [lon, lat] = anchorOf(x.place, lon0, lat0, span, latK);
            return [{ at3: geom.toWorld(lon, lat, 0.03 + (x.raise ?? 0.5) * maxH * k), name: x.label, sub: x.sub, beat: x.beat ?? sched.start, color: toneOf(c, x.tone) }];
          }),
          ...flows.flatMap((f) => {
            if (!f.label || !f.a || !f.b) return [];
            const [ax, ay] = anchorOf(f.a, lon0, lat0, span, latK);
            const [bx, by] = anchorOf(f.b, lon0, lat0, span, latK);
            return [{ at3: lerp3(geom.toWorld(ax, ay, maxH), geom.toWorld(bx, by, maxH), 0.5), name: f.label, beat: f.beat, color: toneOf(c, f.tone, "accent"), lift: 50 }];
          }),
        ]}
      />
      {(scene.pins ?? []).map((p, i) => {
        const beat = sched.beats[`pin:${i}`]!;
        const pt = project(rig, geom.toWorld(p.lon, p.lat, 0.04), L.width, L.height);
        const a = appear(c, beat, 0.4);
        if (a <= 0 || pt.behind) return null;
        return (
          <React.Fragment key={`p${i}`}>
            <div style={{ position: "absolute", left: pt.x - 9, top: pt.y - 9, width: 18, height: 18, borderRadius: 9, background: accent, opacity: a, boxShadow: `0 0 0 ${6 * a}px rgba(255,255,255,0.25)` }} />
            <div style={{ position: "absolute", left: pt.x + 22, top: pt.y, transform: "translateY(-50%)", opacity: a, whiteSpace: "nowrap", textShadow: "0 2px 10px rgba(0,0,0,0.6)" }}>
              <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: c.R.map.label.max, color: c.ink.head }}>{p.label}</div>
              {p.sub ? <div style={{ fontFamily: F.mono, fontSize: c.R.map.sub.max, letterSpacing: 2, color: accent }}>{p.sub.toUpperCase()}</div> : null}
            </div>
          </React.Fragment>
        );
      })}
      <MapTitle title={scene.title} source={scene.source} />
    </>
  );
};

// ---------------------------------------------------------------------------
// US states

const US_GEOM = makeMapGeom(0.01);

export const UsMapBlock: React.FC<{ scene: Of<"usmap"> }> = ({ scene }) => {
  const c = useScene();
  const { L, sched, fps } = c;
  const states = (scene.states ?? []).map((x, i) => ({ ...x, place: pp.findState(x.state), beat: sched.beats[`state:${i}`] }));
  const pose = pp.poseAt(sched.camera, c.frame, fps);
  const placeTarget = (f: pp.Focus | null): Vec3 | null => {
    const p = f?.place ? pp.findState(f.place) : null;
    return p ? US_GEOM.toWorld(p.x, p.y, 0) : null;
  };
  // Tall frames would show the whole country as a thin strip: frame the named states instead (the map bleeds off the sides).
  const aspect = L.width / L.height;
  let base: Vec3 = [0, 0, 0.3];
  let fitW = 9.75;
  const named = states.flatMap((x) => (x.place ? [US_GEOM.toWorld(x.place.x, x.place.y, 0)] : []));
  if (aspect < 0.8 && named.length) {
    const xs = named.map((p) => p[0]);
    const zs = named.map((p) => p[2]);
    fitW = Math.min(7.2, Math.max(5.2, Math.max(...xs) - Math.min(...xs) + 2.4));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const half = 9.75 / 2 - fitW / 2 + 0.4;
    base = [Math.max(-half, Math.min(half, cx)), 0, lerp(0.3, (Math.max(...zs) + Math.min(...zs)) / 2, 0.5)];
  }
  const to = placeTarget(pose.place) ?? base;
  const from = pose.from ? (placeTarget(pose.from) ?? base) : base;
  const target = sched.camera.move === "pan" || sched.camera.move === "rack" ? lerp3(from, to, pose.blend) : base;
  // Tall frames look down more steeply, so the country takes more of the frame's height.
  const tilt = aspect < 0.8 ? 64 : TILT;
  const dist = fitDistance(fitW, fitW * 0.63, FOV, aspect, tilt, 0.94) / pose.zoom;
  const rig = orbitRig(target, dist, tilt, pose.yaw, FOV);
  const dark = c.mode === "dark";
  const baseFill = dark ? BASE_FILL : BASE_FILL_LIGHT;
  const maxH = 0.9;
  const styleOf = (id: string): StateStyle => {
    const first = states.find((x) => x.place?.id === id);
    if (!first) return { h: 0.04, fill: baseFill, edge: dark ? "#ffffff" : "#5A5A5A", edgeOpacity: dark ? 0.5 : 0.6, edgeWidth: 1.4 };
    const k = riseOf(c, first.beat);
    return {
      h: 0.04 + (first.raise ?? 0.5) * maxH * k,
      fill: mixHex(baseFill, toneOf(c, first.tone), k),
      edge: dark ? "#ffffff" : "#4A4A4A",
      edgeOpacity: 0.6 + 0.35 * k,
      edgeWidth: 1.6 + 0.8 * k,
      hatch: first.hatch ? 0.85 * k : 0,
    };
  };
  return (
    <>
      <Stage rig={rig}>
        <USMap3D geom={US_GEOM} styleOf={styleOf} />
      </Stage>
      <PinLabels
        rig={rig}
        titled={Boolean(scene.title)}
        pins={states.flatMap((x) => {
          if (!x.place) return [];
          const k = riseOf(c, x.beat);
          return [{ at3: US_GEOM.toWorld(x.place.x, x.place.y, 0.04 + (x.raise ?? 0.5) * maxH * k), name: x.label, sub: x.sub, beat: x.beat ?? sched.start, color: toneOf(c, x.tone) }];
        })}
      />
      <MapTitle title={scene.title} source={scene.source} />
    </>
  );
};
