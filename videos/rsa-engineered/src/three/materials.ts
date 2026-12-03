// Toon-ramp materials with ordered-dither banding, hard specular strips, rim
// light, screen-door (Bayer) transparency, and a normal/depth output mode used
// by the outline pass. All colours come from the palette; colour management is
// off, so hex values reach the screen unchanged.

import * as THREE from "three";

THREE.ColorManagement.enabled = false;

export const PAL = {
  void: "#0A112D",
  voidDeep: "#070819",
  ink: "#141029",
  ink2: "#1B162D",
  cardInk: "#1B1530",
  yellow: ["#7D4B2F", "#B78031", "#F2B92E", "#FFD23A"],
  gun: ["#1B162D", "#2E2C39", "#3F3E5E", "#5B5C82"],
  chrome: ["#3F3E5E", "#766B7E", "#B2BAAF", "#E0E6E2"],
  red: ["#67362F", "#B0300F", "#DD2F05", "#F05A3C"],
  blue: ["#2E3470", "#4A62C4", "#6E95F0", "#A6C5FC"],
  cream: ["#B78031", "#E1B361", "#F6EAB4", "#FDF0DF"],
  gold: ["#7D4B2F", "#B78031", "#E5C24F", "#FDE7A0"],
  copper: ["#67362F", "#A85A2A", "#E08A3A", "#F2B06A"],
  mint: "#9EFAC1",
  teal: "#0E3B3A",
  rings: ["#B78031", "#7D4B2F", "#67362F", "#462C2C", "#241827"],
  white: "#FDF8EE",
  spark: "#FFB347",
};

/** Shared across every material: render pass (0 colour, 1 normal+depth) and view-space key light. */
export const SHARED = {
  uPass: { value: 0 },
  uLight: { value: new THREE.Vector3(-0.55, 0.65, 0.55).normalize() },
};

export type Fade = { value: number };
export const fade = (v = 1): Fade => ({ value: v });

const BAYER = /* glsl */ `
float bayer4(vec2 p){
  int x = int(mod(p.x, 4.0)); int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return (m[i] + 0.5) / 16.0;
}`;

const VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = mv.xyz;
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;

const TOON_FRAG = /* glsl */ `
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
uniform float uSpec; uniform vec3 uSpecColor;
uniform float uRim; uniform vec3 uRimColor;
uniform float uOpacity; uniform float uFlash; uniform vec3 uFlashColor;
uniform float uXray; uniform vec3 uXrayColor;
uniform sampler2D uMap; uniform float uUseMap;
uniform float uPass; uniform vec3 uLight;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${BAYER}
void main(){
  float b = bayer4(gl_FragCoord.xy);
  if (uOpacity < 0.999 && b >= uOpacity) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  if (uXray > 0.0 && b < uXray) {
    // x-ray shell: pale silhouette line + sparse 1-in-16 fill, nothing in the outline pass
    if (uPass > 0.5) discard;
    float rim = 1.0 - abs(dot(n, normalize(-vV)));
    if (rim > 0.78) { gl_FragColor = vec4(uXrayColor, 1.0); return; }
    if (bayer4(gl_FragCoord.xy + vec2(1.0, 2.0)) < 0.07) { gl_FragColor = vec4(uXrayColor * 0.8, 1.0); return; }
    discard;
  }
  if (uPass > 0.5) { gl_FragColor = vec4(n, clamp(-vV.z / 100.0, 0.0, 0.998)); return; }
  vec3 v = normalize(-vV);
  vec3 l = normalize(uLight);
  float d = dot(n, l) * 0.5 + 0.5;
  d += (b - 0.5) * 0.14;
  vec3 c = d > 0.80 ? uC3 : d > 0.58 ? uC2 : d > 0.36 ? uC1 : uC0;
  if (uUseMap > 0.5) {
    vec4 tx = texture2D(uMap, vUv);
    if (tx.a > 0.5) {
      float f = d > 0.80 ? 1.0 : d > 0.58 ? 0.92 : d > 0.36 ? 0.8 : 0.66;
      c = tx.rgb * f;
    }
  }
  if (uSpec > 0.0) {
    vec3 h = normalize(l + v);
    float s = dot(n, h);
    if (s > 1.0 - uSpec * 0.07 + (b - 0.5) * 0.015) c = uSpecColor;
  }
  float r = 1.0 - max(dot(n, v), 0.0);
  if (uRim > 0.0 && r > 0.70 && n.x > 0.2) c = mix(c, uRimColor, uRim);
  if (uFlash > 0.0 && b < uFlash) c = uFlashColor;
  gl_FragColor = vec4(c, 1.0);
}`;

const UNLIT_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uTint; uniform float uOpacity; uniform float uPass; uniform float uUseMap;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${BAYER}
void main(){
  float b = bayer4(gl_FragCoord.xy);
  if (uOpacity < 0.999 && b >= uOpacity) discard;
  vec4 tx = uUseMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
  if (tx.a < 0.5) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  if (uPass > 0.5) { gl_FragColor = vec4(n, clamp(-vV.z / 100.0, 0.0, 0.998)); return; }
  gl_FragColor = vec4(tx.rgb * uTint, 1.0);
}`;

const col = (hex: string) => new THREE.Color(hex);

export type ToonOpts = {
  spec?: number;
  specColor?: string;
  rim?: number;
  rimColor?: string;
  opacity?: Fade;
  xray?: Fade;
  map?: THREE.Texture;
  side?: THREE.Side;
};

export const toon = (ramp: string[], o: ToonOpts = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: TOON_FRAG,
    side: o.side ?? THREE.FrontSide,
    uniforms: {
      uC0: { value: col(ramp[0]) },
      uC1: { value: col(ramp[1]) },
      uC2: { value: col(ramp[2]) },
      uC3: { value: col(ramp[3]) },
      uSpec: { value: o.spec ?? 0 },
      uSpecColor: { value: col(o.specColor ?? PAL.white) },
      uRim: { value: o.rim ?? 0.0 },
      uRimColor: { value: col(o.rimColor ?? PAL.blue[3]) },
      uOpacity: o.opacity ?? { value: 1 },
      uFlash: { value: 0 },
      uFlashColor: { value: col(PAL.white) },
      uXray: o.xray ?? { value: 0 },
      uXrayColor: { value: col(PAL.cream[2]) },
      uMap: { value: o.map ?? null },
      uUseMap: { value: o.map ? 1 : 0 },
      uPass: SHARED.uPass,
      uLight: SHARED.uLight,
    },
  });

export const unlit = (o: { map?: THREE.Texture; tint?: string; opacity?: Fade; side?: THREE.Side } = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: UNLIT_FRAG,
    side: o.side ?? THREE.FrontSide,
    uniforms: {
      uMap: { value: o.map ?? null },
      uUseMap: { value: o.map ? 1 : 0 },
      uTint: { value: col(o.tint ?? "#FFFFFF") },
      uOpacity: o.opacity ?? { value: 1 },
      uPass: SHARED.uPass,
    },
  });

/** Stepped concentric rings behind the workshop (colour pass only). */
export const ringsMaterial = (opacity: Fade, center: THREE.Vector2) =>
  new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform vec2 uCenter; uniform vec3 uR0; uniform vec3 uR1; uniform vec3 uR2; uniform vec3 uR3; uniform vec3 uR4; uniform vec3 uVoid;
      varying vec3 vW;
      ${BAYER}
      void main(){
        float b = bayer4(gl_FragCoord.xy);
        if (uOpacity < 0.999 && b >= uOpacity) discard;
        float r = length(vW.xy - uCenter) / 1.15 + (b - 0.5) * 0.07;
        vec3 c = r < 1.0 ? uR0 : r < 2.0 ? uR1 : r < 3.0 ? uR2 : r < 4.0 ? uR3 : r < 5.0 ? uR4 : uVoid;
        if (r >= 5.0) discard;
        gl_FragColor = vec4(c, 1.0);
      }`,
    uniforms: {
      uOpacity: opacity,
      uCenter: { value: center },
      uR0: { value: col(PAL.rings[0]) },
      uR1: { value: col(PAL.rings[1]) },
      uR2: { value: col(PAL.rings[2]) },
      uR3: { value: col(PAL.rings[3]) },
      uR4: { value: col(PAL.rings[4]) },
      uVoid: { value: col(PAL.void) },
    },
  });

// ------------------------------------------------------------------ post

export const POST_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const postMaterial = (tColor: THREE.Texture, tND: THREE.Texture, w: number, h: number) =>
  new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor; uniform sampler2D tND; uniform vec2 uRes;
      uniform vec3 uInk; uniform vec3 uVoid; uniform vec3 uVoidDeep; uniform vec3 uGlow; uniform vec3 uGlowLight;
      varying vec2 vUv;
      ${BAYER}
      void main(){
        vec2 px = floor(vUv * uRes);
        vec2 uv = (px + 0.5) / uRes;
        vec2 o = 1.0 / uRes;
        vec3 c = texture2D(tColor, uv).rgb;
        vec4 nd = texture2D(tND, uv);
        bool bg = nd.a > 0.997;
        float edge = 0.0;
        if (!bg) {
          float d = nd.a;
          vec4 q1 = texture2D(tND, uv + vec2(o.x, 0.0));
          vec4 q2 = texture2D(tND, uv - vec2(o.x, 0.0));
          vec4 q3 = texture2D(tND, uv + vec2(0.0, o.y));
          vec4 q4 = texture2D(tND, uv - vec2(0.0, o.y));
          float th = d * 0.04 + 0.002;
          if (q1.a > d + th || q2.a > d + th || q3.a > d + th || q4.a > d + th) edge = 1.0;
          if (q1.a < 0.997 && abs(q1.a - d) < th && dot(nd.rgb, q1.rgb) < 0.6) edge = 1.0;
          if (q3.a < 0.997 && abs(q3.a - d) < th && dot(nd.rgb, q3.rgb) < 0.6) edge = 1.0;
        }
        // crisp bloom: pixels near the emissive LCD mint pick up a dithered mint glow
        if (distance(c, uGlow) > 0.06 && edge < 0.5) {
          float g = 0.0;
          for (int r = 1; r <= 3; r++) {
            float w = r == 1 ? 0.34 : r == 2 ? 0.2 : 0.1;
            float fr = float(r);
            if (distance(texture2D(tColor, uv + vec2(o.x * fr, 0.0)).rgb, uGlow) < 0.06) g += w;
            if (distance(texture2D(tColor, uv - vec2(o.x * fr, 0.0)).rgb, uGlow) < 0.06) g += w;
            if (distance(texture2D(tColor, uv + vec2(0.0, o.y * fr)).rgb, uGlow) < 0.06) g += w;
            if (distance(texture2D(tColor, uv - vec2(0.0, o.y * fr)).rgb, uGlow) < 0.06) g += w;
          }
          if (g > bayer4(px) * 0.9 + 0.05) c = mix(c, uGlowLight, 0.5);
        }
        if (edge > 0.5) c = uInk;
        if (bg && distance(c, uVoid) < 0.02) {
          vec2 p = (uv - 0.5) * vec2(1.0, 1.55);
          float v = length(p) + (bayer4(px) - 0.5) * 0.14;
          if (v > 0.66) c = uVoidDeep;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
    uniforms: {
      tColor: { value: tColor },
      tND: { value: tND },
      uRes: { value: new THREE.Vector2(w, h) },
      uInk: { value: col(PAL.ink) },
      uVoid: { value: col(PAL.void) },
      uVoidDeep: { value: col(PAL.voidDeep) },
      uGlow: { value: col(PAL.mint) },
      uGlowLight: { value: col("#D8FFE6") },
    },
    depthTest: false,
    depthWrite: false,
  });

export const blitMaterial = (t: THREE.Texture) =>
  new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: /* glsl */ `uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }`,
    uniforms: { t: { value: t } },
    depthTest: false,
    depthWrite: false,
  });
