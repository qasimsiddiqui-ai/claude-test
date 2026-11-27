// The news-explainer format: turns a news data file (see topics/*/video.json) into a HyperFrames project.
//   build/<id>/index.html             root: background, one host per scene, header, subtitles
//   build/<id>/compositions/*.html    bg, s1..sN (one per scene), header, captions
//   build/<id>/assets/media/          the images the data file names, copied from the topic folder
//   build/<id>/timing.json            every scene and subtitle time
// Every word, colour, image and time comes from the data file; nothing here is about one topic.
import fs from "node:fs";
import path from "node:path";
import { esc, hl, plain, r3, wordsOf, breakSubtitle } from "./text.mjs";
import { SCENES, SCENE_CSS, TOP, BOTTOM } from "./scenes.mjs";
import { rng, ART_NAMES } from "./art.mjs";

export const THEME = {
  bg: "#050E1A", // ground
  panel: "#0C1B2C", // cards
  ink: "#F3F6F9", // type
  muted: "#93A6BA", // secondary type
  accent: "#2FD27F", // key words, numbers, rules
  accentDeep: "#0B4F30", // fills behind accent
  warm: "#F4C152", // second accent (labels on archive images, highlights)
  subtitle: "#FFFFFF",
  subtitleHighlight: "#6BE8A6",
  earth: "#1F6FD1", // the planet limb at the foot of the frame (set to null for none)
  glow: "#0D2238", // light at the top of the background
  chip: "#111F31", // fact chips
  texture: "stars", // background and panel texture: "stars" or "grid"
};
const rgb = (hex) => {
  const h = String(hex).replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};
// Subtitle band: centred, the block's middle at y = SUB.mid.
const SUB = { top: 1470, height: 140, size: 46, maxChars: 32 };

// ---------- timing ----------
export function computeTiming(c) {
  const fps = c.format.fps;
  const snap = (t) => Math.round(t * fps) / fps;
  const pace = { wordsPerSecond: 2.8, linePause: 0.16, minLine: 1.2, lead: 0.25, firstLead: 0.15, tail: 0.12, hold: 2.0, ...c.pace };
  const scenes = [];
  let t = 0;
  c.scenes.forEach((d, i) => {
    const s = { id: `s${i + 1}`, index: i, type: d.type, data: d, start: snap(t) };
    let cur = s.start + (i === 0 ? pace.firstLead : pace.lead) + (d.lead ?? 0);
    s.lines = (d.lines ?? []).map((raw) => {
      const text = typeof raw === "string" ? raw : raw.text;
      const words = wordsOf(text);
      const spoken = Math.max(pace.minLine, words.length / pace.wordsPerSecond) + (raw.extra ?? 0);
      const line = { text, words, start: snap(cur), end: snap(cur + spoken + pace.linePause) };
      cur = line.end;
      return line;
    });
    const last = i === c.scenes.length - 1;
    s.end = snap(Math.max(cur + (last ? pace.hold : pace.tail) + (d.tail ?? 0), s.start + (d.minDuration ?? 0)));
    s.duration = r3(s.end - s.start);
    scenes.push(s);
    t = s.end;
  });
  const total = r3(scenes[scenes.length - 1].end);
  // One subtitle per script line. It shows from the line's start to one frame before the
  // next line starts, so two subtitles are never on screen together. The last stays to the end.
  const subs = [];
  const allLines = scenes.flatMap((s) => s.lines.map((l) => ({ ...l, scene: s })));
  allLines.forEach((l, i) => {
    const next = allLines[i + 1];
    const start = r3(Math.max(l.start, 0.1));
    let end = next ? Math.min(l.end + 0.25, next.start - 1 / fps) : total - 1 / fps;
    if (next && l.scene !== next.scene) end = Math.min(end, l.scene.end - 1 / fps);
    subs.push({ text: l.text, start, end: r3(end), color: l.scene.data.accent, lines: breakSubtitle(l.text, c.subtitles.maxChars, c.keepTogether ?? []) });
  });
  return { fps, pace, scenes, subs, total };
}

// ---------- shared look ----------
function rootCss(c) {
  const th = c.theme;
  return `
      :root {
        --bg: ${th.bg}; --panel: ${th.panel}; --ink: ${th.ink}; --muted: ${th.muted};
        --accent: ${th.accent}; --accent-deep: ${th.accentDeep}; --warm: ${th.warm};
        --chip: ${th.chip}; --bg-rgb: ${rgb(th.bg)}; --panel-rgb: ${rgb(th.panel)};
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${c.format.width}px; height: ${c.format.height}px; overflow: hidden; background: var(--bg); }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--bg); }
      .host { position: absolute; inset: 0; width: 100%; height: 100%; }
${SCENE_CSS}${
    th.texture === "grid"
      ? `
      .starfill { background-image: linear-gradient(rgba(255,255,255,0.07) 2px, transparent 2px), linear-gradient(90deg, rgba(255,255,255,0.07) 2px, transparent 2px); background-size: 60px 60px; background-position: -1px -1px; }`
      : ""
  }`;
}

function sceneFile(id, css, body, script) {
  return `<template>
  <style>
    #root { position: absolute; inset: 0; overflow: hidden; }
${css}
  </style>
  <div id="root" data-composition-id="${id}" data-width="1080" data-height="1920">
${body}
  </div>
  <script>
    (function () {
      const tl = gsap.timeline({ paused: true });
${script}
      window.__timelines["${id}"] = tl;
    })();
  </script>
</template>
`;
}

// ---------- background: stars (or a circuit grid), slow drift, the planet's limb under the subtitles ----------
function gridTexture(c) {
  // A circuit-board grid: faint lines every 60 px, a few lit traces and nodes in the accent colour.
  const r = rng(c.seed ?? 42);
  const th = c.theme;
  let g = "";
  for (let x = 0; x <= 1240; x += 60) g += `<path d="M${x} 0 V1960" stroke="#fff" stroke-opacity="0.045" stroke-width="2"/>`;
  for (let y = 0; y <= 1960; y += 60) g += `<path d="M0 ${y} H1240" stroke="#fff" stroke-opacity="0.045" stroke-width="2"/>`;
  for (let i = 0; i < 26; i++) {
    let x = Math.floor(r() * 20) * 60,
      y = Math.floor(r() * 32) * 60;
    let d = `M${x} ${y}`;
    for (let k = 0; k < 3; k++) {
      if (r() < 0.5) x += (r() < 0.5 ? -1 : 1) * 60 * (2 + Math.floor(r() * 4));
      else y += (r() < 0.5 ? -1 : 1) * 60 * (2 + Math.floor(r() * 4));
      d += ` L${x} ${y}`;
    }
    g += `<path d="${d}" fill="none" stroke="${th.accent}" stroke-opacity="${(0.12 + r() * 0.16).toFixed(2)}" stroke-width="3" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="6" fill="${th.accent}" fill-opacity="0.45"/>`;
  }
  return g;
}
function buildBg(c, tm) {
  const r = rng(c.seed ?? 42);
  let stars = "";
  for (let i = 0; i < (c.theme.texture === "grid" ? 0 : 170); i++) {
    const x = (r() * 1240).toFixed(1),
      y = (r() * 1960).toFixed(1),
      s = r() < 0.1 ? 2.2 : r() < 0.5 ? 1.5 : 1.0,
      o = (0.15 + r() * 0.4).toFixed(2);
    stars += `<circle cx="${x}" cy="${y}" r="${s}" fill="#fff" opacity="${o}"/>`;
  }
  const th = c.theme;
  const earth = th.earth
    ? `<div id="bg-earth" data-layout-ignore style="position:absolute;left:-1460px;top:1665px;width:4000px;height:4000px;border-radius:50%;background:radial-gradient(circle at 50% 8%, ${th.earth} 0%, #0A2A5C 22%, ${th.bg} 48%);box-shadow:0 -10px 60px rgba(120,190,255,0.45), inset 0 18px 40px rgba(170,220,255,0.5)"></div>`
    : "";
  const css = `
    #root { background: radial-gradient(ellipse at 50% 0%, ${th.glow} 0%, ${th.bg} 60%); }
    #bg-stars { position: absolute; left: -80px; top: -20px; width: 1240px; height: 1960px; }
    #bg-scrim { position: absolute; left: 0; right: 0; top: 1380px; height: 300px; background: linear-gradient(180deg, rgba(${rgb(th.bg)},0) 0%, rgba(${rgb(th.bg)},0.55) 45%, rgba(${rgb(th.bg)},0) 100%); }
    #bg-floor { position: absolute; left: -200px; right: -200px; top: 1560px; height: 520px; background: radial-gradient(ellipse at 50% 100%, ${th.accentDeep} 0%, rgba(${rgb(th.bg)},0) 70%); }
  `;
  const body = `
    <svg id="bg-stars" data-layout-ignore viewBox="0 0 1240 1960" width="1240" height="1960">${th.texture === "grid" ? gridTexture(c) : stars}</svg>
    ${earth}${!th.earth && th.texture === "grid" ? `<div id="bg-floor" data-layout-ignore></div>` : ""}
    <div id="bg-scrim" data-layout-ignore></div>
  `;
  const script = `
      tl.fromTo("#bg-stars", { x: 0, y: 0 }, { x: -70, y: 20, duration: ${tm.total}, ease: "none" }, 0);
      ${th.earth ? `tl.fromTo("#bg-earth", { rotation: 0 }, { rotation: -6, duration: ${tm.total}, ease: "none" }, 0);` : ""}
  `;
  return sceneFile("bg", css, body, script);
}

// ---------- header strip: topic label and a progress tick per scene ----------
function buildHeader(c, tm, media) {
  const h = c.header ?? {};
  const n = tm.scenes.length;
  const bw = 30,
    gap = 8;
  const css = `
    #hd { position: absolute; left: 72px; right: 72px; top: 196px; height: 40px; display: flex; align-items: center; gap: 16px; }
    #hd-flag { width: 51px; height: 34px; border-radius: 5px; overflow: hidden; box-shadow: 0 0 0 2px rgba(255,255,255,0.8); flex: none; }
    #hd-flag img { width: 100%; height: 100%; object-fit: cover; display: block; }
    #hd-logo { height: 34px; flex: none; }
    #hd-logo img { height: 100%; width: auto; display: block; }
    #hd-sep { width: 2px; height: 30px; background: rgba(255,255,255,0.3); flex: none; }
    #hd-label { font-size: 22px; color: var(--ink); }
    #hd-ticks { margin-left: auto; display: flex; gap: ${gap}px; }
    .hd-t { position: relative; width: ${bw}px; height: 6px; border-radius: 3px; background: rgba(255,255,255,0.18); overflow: hidden; }
    .hd-t i { position: absolute; inset: 0; background: var(--accent); display: block; }
  `;
  const body = `
    <div id="hd">
      ${h.flag ? `<div id="hd-flag"><img src="${media(h.flag)}" alt=""></div>` : ""}
      ${h.logo ? `<div id="hd-logo"><img src="${media(h.logo)}" alt=""></div><div id="hd-sep"></div>` : ""}
      <div id="hd-label" class="f-mono">${esc(h.label ?? "")}</div>
      <div id="hd-ticks">${tm.scenes.map((s, i) => `<div class="hd-t"><i id="hd-t${i}"></i></div>`).join("")}</div>
    </div>
  `;
  let script = `
      tl.fromTo("#hd", { opacity: 0, y: -20 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" }, 0.1);
      tl.set(".hd-t i", { scaleX: 0, transformOrigin: "0% 50%" }, 0);
  `;
  tm.scenes.forEach((s, i) => {
    script += `      tl.to("#hd-t${i}", { scaleX: 1, duration: ${s.duration}, ease: "none" }, ${s.start});\n`;
  });
  return sceneFile("header", css, body, script);
}

// ---------- subtitles ----------
function buildCaptions(c, tm) {
  const th = c.theme;
  const css = `
    #cap-box { position: absolute; left: 48px; right: 48px; top: ${SUB.top}px; height: ${SUB.height}px; }
    .sub { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; }
    .sub-in { font-family: "Inter", sans-serif; font-weight: 700; font-size: ${c.subtitles.size}px; line-height: 1.24; letter-spacing: -0.005em; color: ${th.subtitle};
      text-shadow: 0 0 2px rgba(0,0,0,0.85), 0 2px 4px rgba(0,0,0,0.6), 0 3px 18px rgba(0,0,0,0.55); }
    .sub-in .hl { color: var(--sub-hl, ${th.subtitleHighlight}); }
  `;
  const body = `<div id="cap-box">\n${tm.subs
    .map(
      (g, i) =>
        `      <div class="sub clip" id="sub${i}" data-start="${g.start}" data-duration="${r3(g.end - g.start)}" data-track-index="0"><div class="sub-in" id="sub${i}-in"${g.color ? ` style="--sub-hl:${g.color}"` : ""}>${g.lines.map((l) => hl(l)).join("<br>")}</div></div>`,
    )
    .join("\n")}\n    </div>`;
  let script = "";
  tm.subs.forEach((g, i) => {
    const out = r3(Math.max(g.start + 0.2, g.end - 0.1));
    script += `      tl.fromTo("#sub${i}-in", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, ${g.start});\n`;
    if (i < tm.subs.length - 1) script += `      tl.to("#sub${i}-in", { opacity: 0, duration: 0.09, ease: "power2.in" }, ${out});\n`;
  });
  script += `      tl.set({}, {}, ${tm.total});\n`;
  return sceneFile("captions", css, body, script);
}

// ---------- one scene ----------
function buildScene(c, tm, s, media) {
  // A scene may set its own accent colour ("accent": "#hex"), e.g. red for a fall.
  const th = s.data.accent ? { ...c.theme, accent: s.data.accent } : c.theme;
  const ctx = {
    c,
    th,
    d: s.data,
    s,
    id: s.id,
    o: `${s.id}-o`, // class for elements that leave at the scene's end
    dur: s.duration,
    lines: s.lines,
    media,
    // When an element appears: { at: seconds into the scene } or { line: n, delay: seconds }.
    at(item, dflt) {
      if (item?.at != null) return item.at;
      if (item?.line != null) {
        const l = s.lines[item.line];
        if (!l) throw new Error(`${s.id}: line ${item.line} does not exist`);
        return r3(l.start - s.start + (item.delay ?? 0));
      }
      return dflt;
    },
  };
  const { body, script } = SCENES[s.type](ctx);
  const last = s.index === tm.scenes.length - 1;
  // Leave cleanly: everything lifts and fades in the last 0.1 s (3 frames), all at once, so no frame
  // at a seam is left nearly empty; the background stays (one stage).
  const exit = last ? "" : `\n      tl.to(".${ctx.o}", { opacity: 0, y: -20, duration: 0.1, ease: "power2.in" }, ${r3(s.duration - 0.1)});`;
  const css = s.data.accent ? `    #root { --accent: ${s.data.accent}; }` : "";
  return sceneFile(s.id, css, body, script + exit + `\n      tl.set({}, {}, ${s.duration});`);
}

// ---------- root ----------
function buildIndex(c, tm) {
  const { width, height, fps } = c.format;
  const host = (id, start, dur, track, kind, z) =>
    `      <div id="${id}" class="host" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-start="${r3(start)}" data-duration="${r3(dur)}" data-track-index="${track}" data-track-kind="${kind}" data-width="${width}" data-height="${height}" style="z-index:${z}"></div>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <title>${esc(c.title ?? c.id)}</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>${rootCss(c)}
    </style>
  </head>
  <body>
    <!-- Generated by src/news/build.mjs from ${esc(c.__source ?? "a data file")}. Edit the data file, not this file. -->
    <div id="root" data-composition-id="main" data-start="0" data-duration="${tm.total}" data-width="${width}" data-height="${height}" data-fps="${fps}">
${host("bg", 0, tm.total, 0, "graphics", 0)}
${tm.scenes.map((s) => host(s.id, s.start, s.duration, 1, "graphics", 2)).join("\n")}
${host("header", 0, tm.total, 2, "graphics", 6)}
${host("captions", 0, tm.total, 3, "captions", 10)}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`;
}

// ---------- validate ----------
export function validate(c, assetDir) {
  const errs = [],
    warns = [];
  if (!c.id || !/^[a-z0-9-]+$/.test(c.id)) errs.push("id: lowercase letters, digits and dashes");
  if (!c.scenes?.length) errs.push("scenes missing");
  (c.scenes ?? []).forEach((d, i) => {
    const where = `scenes[${i}] (${d.type})`;
    if (!SCENES[d.type]) errs.push(`${where}: unknown type; use one of ${Object.keys(SCENES).join(", ")}`);
    if (!d.lines?.length) errs.push(`${where}: lines missing (the script for this scene)`);
    (d.lines ?? []).forEach((raw, j) => {
      const text = typeof raw === "string" ? raw : raw.text;
      const n = wordsOf(text).length;
      if (n < 5 || n > 9) warns.push(`${where} line ${j}: ${n} words ("${plain(text)}"); subtitles read best at 5-9`);
      if ((text.match(/\*/g) ?? []).length % 2) errs.push(`${where} line ${j}: unmatched * in "${text}"`);
      const br = breakSubtitle(text, c.subtitles.maxChars, c.keepTogether ?? []);
      if (br.length > 2 || br.some((l) => plain(l).length > c.subtitles.maxChars + 2)) warns.push(`${where} line ${j}: does not fit 2 lines of ${c.subtitles.maxChars} characters`);
    });
    const need = { headline: ["image", "title"], profile: ["name"], photo: ["image"], timeline: ["events"], stat: ["value"], quote: ["quote"], closing: ["question"] }[d.type] ?? [];
    for (const k of need) if (d[k] == null) errs.push(`${where}: ${k} missing`);
    if (d.type === "profile" && !d.image && !d.illustration) errs.push(`${where}: give image or illustration`);
    for (const a of [d.art, d.illustration, ...(d.cards ?? []).map((k) => k.art)].filter(Boolean)) if (!ART_NAMES.includes(a)) errs.push(`${where}: unknown illustration "${a}"`);
  });
  // Every image named anywhere must exist in the topic's assets folder.
  const files = new Set();
  const walk = (v) => {
    if (typeof v === "string" && /\.(jpe?g|png|svg|webp|gif)$/i.test(v)) files.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(c.scenes);
  walk(c.header);
  for (const f of files) if (!fs.existsSync(path.join(assetDir, f))) errs.push(`image not found: ${path.join(assetDir, f)}`);
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(JSON.stringify(c))) errs.push("emoji found: this machine has no emoji font, they render as boxes");
  if (errs.length) throw new Error("data file problems:\n  - " + errs.join("\n  - "));
  return warns;
}

// ---------- build ----------
export function buildNews(content, { projectRoot, outDir }) {
  const c = structuredClone(content);
  c.format = { width: 1080, height: 1920, fps: 30, ...c.format };
  c.theme = { ...THEME, ...c.theme };
  c.subtitles = { size: SUB.size, maxChars: SUB.maxChars, ...c.subtitles };
  const topicDir = c.__dir ?? projectRoot;
  const assetDir = path.resolve(topicDir, c.assets ?? "assets");
  const warns = validate(c, assetDir);
  const tm = computeTiming(c);
  if (tm.total < 30 || tm.total > 45) warns.push(`length ${tm.total}s is outside 30-45 s`);
  for (const w of warns) console.warn(`warning: ${w}`);

  fs.rmSync(path.join(outDir, "compositions"), { recursive: true, force: true });
  fs.rmSync(path.join(outDir, "assets/media"), { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, "compositions"), { recursive: true });
  fs.mkdirSync(path.join(outDir, "assets/vendor"), { recursive: true });
  fs.mkdirSync(path.join(outDir, "assets/media"), { recursive: true });
  fs.copyFileSync(path.join(projectRoot, "vendor/gsap.min.js"), path.join(outDir, "assets/vendor/gsap.min.js"));
  const media = (src) => {
    const name = path.basename(src);
    fs.copyFileSync(path.join(assetDir, src), path.join(outDir, "assets/media", name));
    return `assets/media/${name}`;
  };

  const files = {
    "compositions/bg.html": buildBg(c, tm),
    "compositions/header.html": buildHeader(c, tm, media),
    "compositions/captions.html": buildCaptions(c, tm),
  };
  for (const s of tm.scenes) files[`compositions/${s.id}.html`] = buildScene(c, tm, s, media);
  files["index.html"] = buildIndex(c, tm);
  for (const [f, txt] of Object.entries(files)) fs.writeFileSync(path.join(outDir, f), txt);
  fs.writeFileSync(
    path.join(outDir, "hyperframes.json"),
    JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, authoringSkill: "hyperframes" }, null, 2),
  );
  const timing = {
    total: tm.total,
    fps: tm.fps,
    scenes: tm.scenes.map((s) => ({ id: s.id, type: s.type, start: s.start, end: s.end, lines: s.lines.map((l) => ({ text: plain(l.text), start: l.start, end: l.end, words: l.words.length })) })),
    captions: tm.subs.map((g) => ({ text: g.lines.map(plain).join(" / "), start: g.start, end: g.end })),
  };
  fs.writeFileSync(path.join(outDir, "timing.json"), JSON.stringify(timing, null, 2));
  return { timing, words: tm.scenes.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.words.length, 0), 0) };
}
export { TOP, BOTTOM };
