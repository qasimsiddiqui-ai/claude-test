import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import { bodyStyle, displayStyle, ImageLabel, SIDE } from "../../news/ui";
import { globeBeats, popAt, rampAt } from "../beats";
import { isLand } from "../landmask";
import { CaptionBlock, captionTop, SceneTitle, sceneTitleBottom, Void } from "../overlay";
import { Dust, Glow, project, pxPerUnit, Stage, useDisposable, worldYAt, type Rig, type Vec3 } from "../three";
import type { E3SceneProps, E3Theme } from "../types";

const R = 0.78;
const PIN_LEN = R * 0.42;
const ARC_START = -2.2;
const deg = THREE.MathUtils.degToRad;

/** A point on a sphere of radius r: lon 0 faces +Z (the camera), north is +Y. */
const latLon = (lat: number, lon: number, r: number) =>
  new THREE.Vector3(Math.cos(deg(lat)) * Math.sin(deg(lon)), Math.sin(deg(lat)), Math.cos(deg(lat)) * Math.cos(deg(lon))).multiplyScalar(r);

// A dot-matrix Earth (land from Natural Earth) with a glowing atmosphere. It
// turns to the place and a pin rises there with pulsing rings; an inclined
// orbit ring draws itself and a craft travels along it. Not to scale.
export const Globe: React.FC<E3SceneProps<"globe">> = ({ scene, duration, lines, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const place = scene.place;
  const orbit = scene.orbit;

  const { place: placeAt, orbit: orbitAt, caption: captionAt } = globeBeats(lines, !!place, !!orbit);

  const k = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: easeInOut });
  const turn = pop(frame, fps, 0, 22, 1.4);
  const lat = place?.lat ?? 18;
  const lon = place?.lon ?? 20;
  // The place ends up a little up and left of centre: its pin stands out in
  // profile and its label has room on the right.
  const rotX = (deg(lat) - deg(8)) * turn;
  const rotY = -deg(lon) - deg(20) + (1 - turn) * 1.9 - k * 0.14;
  const pin = popAt(frame, fps, placeAt, 14, 0.8);
  const ring = rampAt(frame, orbitAt, 36, easeInOut);
  const base: Rig = { pos: [0, 0.5, 10.2], target: [0, 0.18, 0], fov: 30 };
  const rig: Rig = { ...base, pos: [0, 0.5, 10.2 - k * 0.5] };

  // Orbit: a ring seen almost edge-on, tipped in the picture plane by the
  // inclination (so the angle on screen is the inclination), opening slowly.
  const inc = orbit?.inclination ?? 0;
  const sinI = Math.abs(Math.sin(deg(inc)));
  const cosI = Math.abs(Math.cos(deg(inc)));
  const ORBIT_R = R * Math.min(1.5, Math.max(1.25, 0.95 / Math.max(0.3, sinI)));

  // Layout: the globe (and its orbit) is scaled and centred to fill the band
  // between the title and the caption, with a little room for the camera push.
  const ppu = pxPerUnit(base);
  const capTop = captionTop(scene.caption, scene.facts) - (scene.source ? 50 : 0);
  const bandTop = sceneTitleBottom(scene.title) + 20;
  const bandBottom = capTop - 30;
  const halfH = Math.max(R * 1.12 + (place ? 0.12 : 0), orbit ? 0.9 * ORBIT_R * (sinI + 0.28 * cosI) + 0.1 : 0);
  const halfW = Math.max(R * 1.12, orbit ? ORBIT_R * (cosI + 0.1) + 0.12 : 0);
  const fit = 0.94 * Math.min(1.3, (bandBottom - bandTop) / 2 / ppu / halfH, 500 / ppu / halfW);
  const center = new THREE.Vector3(0, worldYAt(base, (bandTop + bandBottom) / 2), 0);
  const toWorld = (v: THREE.Vector3) => v.multiplyScalar(fit).add(center);

  const euler = new THREE.Euler(rotX, rotY, 0, "XYZ");
  const head = place ? toWorld(latLon(place.lat, place.lon, R + PIN_LEN * pin).applyEuler(euler)) : null;
  const headPx = head ? project(rig, head) : null;

  const orbitQ = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), deg(inc))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2 + k * 0.08));
  // The craft leads the ring while it draws itself, then keeps going round.
  const theta = ARC_START + Math.PI * 2 * ring + (Number.isFinite(orbitAt) ? Math.max(0, frame - orbitAt - 36) : 0) * 0.02;
  const craft = new THREE.Vector3(Math.cos(theta) * ORBIT_R, 0, Math.sin(theta) * ORBIT_R).applyQuaternion(orbitQ);
  const craftPx = project(rig, toWorld(craft.clone()));
  const craftLabelW = (orbit?.label?.length ?? 0) * 21;
  const orbitEuler = new THREE.Euler().setFromQuaternion(orbitQ);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Void t={t} glowY={46} />
      <Stage rig={rig} t={t} keyX={-5} envIntensity={0.3}>
        <Dust t={frame} seed={scene.id} color={t.light} count={260} spread={[12, 16, 8]} size={0.045} />
        <Glow position={[0, center.y, -1.2]} size={R * 5.5 * fit} color={t.accent} opacity={0.28} />
        <group position={[0, center.y, 0]} scale={[fit, fit, fit]}>
          <Earth t={t} rotation={[rotX, rotY, 0]} />
          {place ? (
            <group rotation={[rotX, rotY, 0]}>
              <Pin t={t} lat={place.lat} lon={place.lon} rise={pin} pulse={frame - placeAt} />
            </group>
          ) : null}
          {orbit ? (
            <group rotation={orbitEuler}>
              {ring > 0 ? (
                <mesh rotation={[Math.PI / 2, 0, ARC_START]}>
                  <torusGeometry args={[ORBIT_R, 0.009, 8, 240, Math.PI * 2 * ring]} />
                  <meshBasicMaterial color={t.accent2} transparent opacity={0.95} />
                </mesh>
              ) : null}
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[ORBIT_R, 0.03, 8, 240]} />
                <meshBasicMaterial color={t.accent2} transparent opacity={0.12 * ring} depthWrite={false} blending={THREE.AdditiveBlending} />
              </mesh>
            </group>
          ) : null}
          {orbit && ring > 0.2 ? <Craft t={t} position={[craft.x, craft.y, craft.z]} theta={theta} enter={rampAt(frame, orbitAt + 6, 10)} /> : null}
        </group>
      </Stage>

      <SceneTitle text={scene.title} t={t} />

      {place && headPx && pin > 0.6 ? <PinLabel t={t} x={headPx.x} y={headPx.y} text={place.label} o={rampAt(frame, placeAt + 8, 10)} /> : null}
      {orbit?.label && ring > 0.4 ? (
        <div
          style={{
            position: "absolute",
            left: craftPx.x + 26 + craftLabelW > 1060 ? craftPx.x - 26 - craftLabelW : craftPx.x + 26,
            top: craftPx.y - 46,
            ...bodyStyle(26, 800),
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: t.accent2,
            // Hidden while the craft passes behind the globe.
            opacity: rampAt(frame, orbitAt + 12, 10) * interpolate(craft.z, [-0.25 * R, 0.05 * R], [0, 1], clamp),
            textShadow: "0 3px 10px rgba(0,0,0,0.85)",
            whiteSpace: "nowrap",
          }}
        >
          {orbit.label}
        </div>
      ) : null}
      {scene.source ? <ImageLabel text={scene.source} style={{ right: SIDE, top: capTop - 2 }} opacity={ramp(frame, 12, 10)} /> : null}
      <CaptionBlock t={t} caption={scene.caption} facts={scene.facts} at={captionAt} top={capTop + (scene.source ? 40 : -10)} />
    </AbsoluteFill>
  );
};

/** Ocean sphere, land dots, graticule, rim light and atmosphere. */
const Earth: React.FC<{ t: E3Theme; rotation: Vec3 }> = ({ t, rotation }) => {
  const dots = useDisposable(() => {
    // Fibonacci lattice: evenly spread points; keep the ones on land.
    const N = 16000;
    const golden = Math.PI * (3 - Math.sqrt(5));
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N;
      const lat = THREE.MathUtils.radToDeg(Math.asin(y));
      const lonR = (i * golden) % (Math.PI * 2);
      const lon = THREE.MathUtils.radToDeg(lonR) - 180;
      if (isLand(lat, lon)) pts.push(latLon(lat, lon, R * 1.003));
    }
    const geom = new THREE.CircleGeometry(R * 0.0105, 6);
    const mesh = new THREE.InstancedMesh(geom, new THREE.MeshBasicMaterial({ color: t.light }), pts.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const z = new THREE.Vector3(0, 0, 1);
    const one = new THREE.Vector3(1, 1, 1);
    pts.forEach((p, i) => {
      q.setFromUnitVectors(z, p.clone().normalize());
      m.compose(p, q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    return { mesh, dispose: () => (geom.dispose(), (mesh.material as THREE.Material).dispose()) };
  }, [t.light]);

  const graticule = useDisposable(() => {
    const pos: number[] = [];
    const seg = (a: THREE.Vector3, b: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (let lon = -180; lon < 180; lon += 30) for (let lat = -88; lat < 88; lat += 4) seg(latLon(lat, lon, R * 1.001), latLon(lat + 4, lon, R * 1.001));
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 4) seg(latLon(lat, lon, R * 1.001), latLon(lat, lon + 4, R * 1.001));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }, []);

  const rim = useMemo(() => glowShader(t.accent, "pow(1.0 - abs(vN.z), 4.0) * 0.7", 0.85), [t.accent]);
  const atmosphere = useMemo(() => glowShader(t.accent, "pow(clamp(0.62 - vN.z, 0.0, 1.0), 3.0) * 1.3", 1 / 1.3), [t.accent]);

  return (
    <>
      <group rotation={rotation}>
        <mesh>
          <sphereGeometry args={[R, 72, 48]} />
          <meshStandardMaterial color={t.deep} roughness={0.6} metalness={0.15} emissive={t.deep} emissiveIntensity={0.35} />
        </mesh>
        <primitive object={dots.mesh} />
        <lineSegments geometry={graticule}>
          <lineBasicMaterial color={t.accent} transparent opacity={0.16} />
        </lineSegments>
      </group>
      <mesh scale={[1.004, 1.004, 1.004]}>
        <sphereGeometry args={[R, 72, 48]} />
        <shaderMaterial args={[rim]} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh scale={[1.1, 1.1, 1.1]}>
        <sphereGeometry args={[R, 72, 48]} />
        <shaderMaterial args={[atmosphere]} side={THREE.BackSide} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </>
  );
};

/**
 * Additive glow shell: brightness `intensity` (GLSL, of the view-space normal
 * vN) in `color`; alpha is the same times `alpha`. For the rim light and the
 * atmosphere.
 */
const glowShader = (color: string, intensity: string, alpha: number) => ({
  uniforms: { color: { value: new THREE.Color(color) } },
  vertexShader: "varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `uniform vec3 color; varying vec3 vN; void main(){ float i = ${intensity}; gl_FragColor = vec4(color * i, i * ${alpha.toFixed(3)}); }`,
});

/** A light beam rising from the surface with a bright head and two pulsing rings at its foot. */
const Pin: React.FC<{ t: E3Theme; lat: number; lon: number; rise: number; pulse: number }> = ({ t, lat, lon, rise, pulse }) => {
  const base = latLon(lat, lon, R * 1.004);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), base.clone().normalize());
  const len = PIN_LEN * Math.max(0.001, rise);
  const ringAt = (offset: number) => {
    const p = pulse < 0 ? 0 : (((pulse + offset) % 36) + 36) % 36 / 36;
    return { s: 0.04 + p * 0.22, o: (1 - p) * 0.9 * Math.min(1, rise) };
  };
  const rings = [ringAt(0), ringAt(18)];
  return (
    <group position={[base.x, base.y, base.z]} quaternion={q}>
      <mesh position={[0, len / 2, 0]} scale={[1, len, 1]}>
        <cylinderGeometry args={[0.012, 0.02, 1, 12]} />
        <meshBasicMaterial color={t.accent} />
      </mesh>
      <mesh position={[0, len, 0]} scale={[rise, rise, rise]}>
        <sphereGeometry args={[0.05, 20, 14]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <Glow position={[0, len, 0]} size={0.5 * rise} color={t.accent} opacity={0.9} />
      {rings.map((r, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} scale={[r.s / 0.1, r.s / 0.1, 1]}>
          <ringGeometry args={[0.085, 0.1, 48]} />
          <meshBasicMaterial color={t.accent} transparent opacity={r.o} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

/** A small spacecraft: a body with two solar panels, banking along the orbit. */
const Craft: React.FC<{ t: E3Theme; position: Vec3; theta: number; enter: number }> = ({ t, position, theta, enter }) => (
  <group position={position} rotation={[0.3, -theta, 0.2]} scale={[enter, enter, enter]}>
    <mesh>
      <cylinderGeometry args={[0.035, 0.035, 0.16, 16]} />
      <meshStandardMaterial color="#f2f4f8" metalness={0.5} roughness={0.3} />
    </mesh>
    {[-1, 1].map((s) => (
      <mesh key={s} position={[s * 0.15, 0, 0]}>
        <boxGeometry args={[0.2, 0.005, 0.07]} />
        <meshStandardMaterial color={t.accent2} emissive={t.accent2} emissiveIntensity={0.6} metalness={0.4} roughness={0.35} />
      </mesh>
    ))}
    <Glow position={[0, 0, 0]} size={0.5} color={t.accent2} opacity={0.6} />
  </group>
);

const PinLabel: React.FC<{ t: E3Theme; x: number; y: number; text: string; o: number }> = ({ t, x, y, text, o }) => (
  <div style={{ position: "absolute", left: Math.min(x + 20, 1050 - (text.length * 26 + 50)), top: y - 76, opacity: o, translate: `${interpolate(o, [0, 1], [-16, 0])}px 0px` }}>
    <div
      style={{
        ...displayStyle(48),
        padding: "10px 22px 8px",
        borderRadius: 16,
        background: `linear-gradient(180deg, ${t.deep}f2, ${t.bg}f2)`,
        border: `3px solid ${t.accent}`,
        boxShadow: `0 14px 40px rgba(0,0,0,0.55), 0 0 30px ${t.accent}55`,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  </div>
);
