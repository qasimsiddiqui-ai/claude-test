// Two formats share this entry point: "kind": "news" goes to src/news/build.mjs; the rest of this
// file is the original "versus rounds" format.
// Turns a versus content file (see content.json) into a HyperFrames project:
//   build/<id>/index.html            root: scene hosts + overlay hosts
//   build/<id>/compositions/*.html   one scene per file (hook, r1..rN, verdict) + scorebar, wipes, captions
//   build/<id>/timing.json           every line, word and scene time the generator derived
// Nothing in here is specific to one video: every word, colour and time comes from the content file.
import fs from "node:fs";
import path from "node:path";
import { icon } from "./icons.mjs";
import { buildNews } from "./news/build.mjs";

const SAFE = { left: 120, width: 768, top: 230, captionTop: 1290, captionBottom: 1540 };

// ---------- helpers ----------
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const wordsOf = (s) => String(s).trim().split(/\s+/).filter(Boolean);
const r3 = (n) => Math.round(n * 1000) / 1000;
const js = (v) => JSON.stringify(v);

function hexToRgba(hex, a) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// League Gothic is condensed: an uppercase glyph is about 0.42 em wide on average.
const GOTHIC_EM = 0.42;
function gothicSize(text, maxWidth, maxSize, minSize = 40) {
  const chars = Math.max(1, String(text).length);
  return Math.max(minSize, Math.min(maxSize, Math.floor(maxWidth / (chars * GOTHIC_EM))));
}
// Split a phrase into at most two balanced lines.
function balance2(text) {
  const w = wordsOf(text);
  if (w.length < 2) return [text];
  let best = null;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(" "),
      b = w.slice(i).join(" ");
    const score = Math.max(a.length, b.length);
    if (!best || score < best.score) best = { score, lines: [a, b] };
  }
  return best.lines;
}
function fitPhrase(text, maxWidth, maxSize) {
  const one = gothicSize(text, maxWidth, maxSize);
  if (one >= maxSize * 0.82) return { lines: [text], size: one };
  const lines = balance2(text);
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
  return { lines, size: gothicSize("x".repeat(longest), maxWidth, Math.round(maxSize * 0.7)) };
}

// ---------- timing ----------
export function computeTiming(c) {
  const fps = c.format?.fps ?? 30;
  const snap = (t) => Math.round(t * fps) / fps;
  const pace = { wordsPerSecond: 2.8, linePause: 0.2, minLine: 1.2, captionWordsPerGroup: 3, ...c.pace };
  const lead = { hook: 0.15, round: 0.6, verdict: 0.35, ...(c.pace?.lead ?? {}) };
  const tail = { hook: 0.1, round: 0.3, verdict: c.verdict?.hold ?? 2.5 };

  const scenes = [];
  scenes.push({ id: "hook", kind: "hook", data: c.hook, lines: c.hook.lines });
  c.rounds.forEach((r, i) => scenes.push({ id: `r${i + 1}`, kind: "round", index: i, data: r, lines: r.lines }));
  scenes.push({ id: "verdict", kind: "verdict", data: c.verdict, lines: c.verdict.lines });

  let t = 0;
  for (const s of scenes) {
    s.start = snap(t);
    let cur = s.start + lead[s.kind];
    s.timedLines = s.lines.map((l) => {
      const w = wordsOf(l.text);
      const spoken = Math.max(pace.minLine, w.length / pace.wordsPerSecond);
      const line = { ...l, words: w, start: r3(cur), spokenEnd: r3(cur + spoken), end: r3(cur + spoken + pace.linePause) };
      // Word times: spread the spoken span by word length, the way speech roughly does.
      const weights = w.map((x) => x.replace(/[^\p{L}\p{N}]/gu, "").length + 2);
      const total = weights.reduce((a, b) => a + b, 0);
      let wt = line.start;
      line.wordTimes = w.map((x, i) => {
        const d = (spoken * weights[i]) / total;
        const o = { text: x, start: r3(wt), end: r3(wt + d) };
        wt += d;
        return o;
      });
      cur += spoken + pace.linePause;
      return line;
    });
    s.end = snap(cur + tail[s.kind]);
    s.duration = r3(s.end - s.start);
    t = s.end;
  }
  const total = scenes[scenes.length - 1].end;

  // Caption groups, never across lines: break at sentence ends first, keep names whole
  // (each side's short name plus pace.keepTogether), then split what is left into balanced
  // pieces of at most N units and about captionMaxChars characters.
  const maxChars = pace.captionMaxChars ?? 22;
  const keep = [c.sides.a.short, c.sides.b.short, ...(pace.keepTogether ?? [])]
    .map((p) => wordsOf(p.toLowerCase()))
    .sort((x, y) => y.length - x.length);
  const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}'’]+$/u, "");
  const groups = [];
  const allLines = scenes.flatMap((s) => s.timedLines.map((l) => ({ ...l, scene: s })));
  allLines.forEach((l, li) => {
    // 1. units: runs of words that must stay together
    const units = [];
    for (let i = 0; i < l.words.length; ) {
      const m = keep.find((p) => p.every((pw, j) => i + j < l.words.length && bare(l.words[i + j]) === pw && (j === p.length - 1 || !/[.?!,]$/.test(l.words[i + j]))));
      const n = m ? m.length : 1;
      units.push(l.wordTimes.slice(i, i + n));
      i += n;
    }
    const txt = (u) => u.map((w) => w.text).join(" ");
    // 2. segments: end at . ? !
    const segs = [[]];
    units.forEach((u, i) => {
      segs[segs.length - 1].push(u);
      if (/[.?!]$/.test(txt(u)) && i < units.length - 1) segs.push([]);
    });
    // 3. balanced split of each segment, preferring breaks after commas
    const pieces = [];
    for (const seg of segs) {
      const chars = txt(seg.flat()).length;
      const k = Math.max(1, Math.ceil(seg.length / pace.captionWordsPerGroup), Math.ceil(chars / maxChars));
      let best = null;
      const rec = (start, left, acc) => {
        if (left === 1) {
          const parts = [...acc, seg.slice(start)];
          if (parts.some((p) => !p.length || p.length > pace.captionWordsPerGroup)) return;
          const len = parts.map((p) => txt(p.flat()).length);
          const comma = parts.slice(0, -1).filter((p) => /,$/.test(txt(p[p.length - 1]))).length;
          const lone = seg.length >= 3 ? parts.filter((p) => p.length === 1).length : 0;
          const score = Math.max(...len) - 6 * comma + 8 * lone;
          if (!best || score < best.score) best = { score, parts };
          return;
        }
        for (let e = start + 1; e < seg.length; e++) rec(e, left - 1, [...acc, seg.slice(start, e)]);
      };
      for (let kk = Math.min(k, seg.length); !best && kk <= seg.length; kk++) rec(0, kk, []);
      pieces.push(...best.parts);
    }
    pieces.forEach((p, g) => {
      const ws = p.flat();
      groups.push({ line: l, lineIndex: li, words: ws, start: ws[0].start, lastWordEnd: ws[ws.length - 1].end, lastInLine: g === pieces.length - 1 });
    });
  });
  groups.forEach((g, i) => {
    const next = groups[i + 1];
    // Stay up until the next group starts (no flicker inside a line); a long silence ends it earlier.
    const hardEnd = g.lastInLine ? g.line.end + 0.35 : g.lastWordEnd;
    g.end = r3(next ? Math.min(next.start, Math.max(hardEnd, g.lastWordEnd + 0.25)) : total - 0.05);
    if (next && g.end > next.start) g.end = next.start;
    g.showAt = r3(Math.max(0.12, g.start - 0.04));
  });

  return { fps, pace, scenes, groups, total: r3(total) };
}

// ---------- shared look ----------
function rootCss(c) {
  const th = c.theme,
    A = c.sides.a,
    B = c.sides.b;
  return `
      :root {
        --ground: ${th.ground}; --ink: ${th.ink}; --hl: ${th.highlight};
        --a: ${A.color}; --a-deep: ${A.deep}; --a-text: ${A.text};
        --b: ${B.color}; --b-deep: ${B.deep}; --b-text: ${B.text};
        --display: "League Gothic", "Oswald", sans-serif;
        --label: "Oswald", sans-serif;
        --caption: "Inter", sans-serif;
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${c.format.width}px; height: ${c.format.height}px; overflow: hidden; background: var(--ground); }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--ground); }
      .host { position: absolute; inset: 0; width: 100%; height: 100%; }
      .gothic { font-family: var(--display); font-weight: 400; text-transform: uppercase; line-height: 0.9; letter-spacing: 0.005em; }
      .label { font-family: var(--label); font-weight: 600; text-transform: uppercase; letter-spacing: 0.2em; line-height: 1; }
      .dots { position: absolute; inset: 0; background-image: radial-gradient(circle, currentColor 2.2px, transparent 2.8px); background-size: 15px 15px; }
      .mask { overflow: hidden; display: block; }
      .gothic.mask { line-height: 1.04; }
      .mask > span { display: inline-block; }
      .ltr { display: inline-block; }
      .panel { position: absolute; left: ${SAFE.left}px; width: ${SAFE.width}px; height: 258px; }
      .panel-fill { position: absolute; inset: 0; clip-path: polygon(0 0, 100% 0, 100% 72%, 94% 100%, 0 100%); }
      .panel-dots { position: absolute; top: 0; right: 0; width: 46%; height: 100%; opacity: 0.16; clip-path: polygon(0 0, 100% 0, 100% 72%, 87% 100%, 0 100%); }
      .panel-copy { position: absolute; left: 34px; right: 34px; top: 22px; bottom: 18px; display: flex; flex-direction: column; justify-content: center; }
      .panel-name { font-size: 28px; opacity: 0.85; margin-bottom: 10px; }
      .stamp { position: absolute; right: 18px; top: -44px; padding: 6px 20px 0; border: 7px solid currentColor; font-size: 86px; background: var(--ground); }
      .tile { position: absolute; top: 0; display: flex; flex-direction: column; justify-content: space-between; padding: 18px 16px; }
  `;
}

const sideCss = (k) => ({ bg: `var(--${k})`, deep: `var(--${k}-deep)`, fg: `var(--${k}-text)` });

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

// Letters that rise out of a mask, one after another.
function maskedLetters(id, text) {
  return [...String(text)]
    .map((ch, i) => (ch === " " ? `<span class="ltr">&nbsp;</span>` : `<span class="ltr" id="${id}-l${i}">${esc(ch)}</span>`))
    .join("");
}

// ---------- hook ----------
function buildHook(c, tm, s) {
  const A = c.sides.a,
    B = c.sides.b;
  const W = SAFE.width;
  const aSizes = A.lines.map((l, i) => gothicSize(l, W, i === 0 ? 232 : 170));
  const bSizes = B.lines.map((l, i) => gothicSize(l, W, i === 0 ? 170 : 210));
  const rounds = s.timedLines.find((l) => l.beat === "rounds") ?? s.timedLines[1];
  const tR = rounds ? r3(rounds.start - s.start) : null;
  const nRounds = c.rounds.length;
  const pips = Array.from({ length: nRounds }, (_, i) => `<i class="pip" id="hk-pip${i}"></i>`).join("");
  const kicker = c.hook.kicker ?? `${nRounds} rounds · 1 winner`;
  const kSize = gothicSize(kicker, 640, 96);

  const css = `
    #hk-b { position: absolute; inset: 0; background: var(--b); }
    #hk-bdots { color: var(--b-deep); opacity: 0.35; clip-path: polygon(0 62%, 100% 46%, 100% 100%, 0 100%); }
    #hk-a { position: absolute; inset: 0; background: var(--a); clip-path: polygon(0 0, 100% 0, 100% 760px, 0 1040px); }
    #hk-adots { color: var(--a-deep); opacity: 0.3; clip-path: polygon(0 0, 100% 0, 100% 30%, 0 8%); }
    #hk-slash { position: absolute; inset: 0; background: var(--ground); clip-path: polygon(0 1040px, 100% 760px, 100% 788px, 0 1068px); }
    #hk-atext { position: absolute; left: ${SAFE.left}px; top: 300px; width: ${W}px; color: var(--a-text); }
    #hk-btext { position: absolute; left: ${SAFE.left}px; top: 1036px; width: ${W}px; color: var(--b-text); text-align: right; }
    .hk-meta { font-size: 30px; margin: 0 0 18px; opacity: 0.85; }
    #hk-btext .hk-meta { margin: 20px 0 0; }
    #hk-vs { position: absolute; left: ${SAFE.left + W / 2 - 100}px; top: 806px; width: 200px; height: 200px; }
    #hk-vs-d { position: absolute; inset: 22px; background: var(--ink); transform: rotate(45deg); }
    #hk-vs-t { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--ground); font-size: 120px; padding-top: 10px; }
    #hk-band-wrap { position: absolute; left: 540px; top: 902px; width: 0; height: 0; transform: rotate(-14.5deg); }
    #hk-band { position: absolute; left: -760px; top: -78px; width: 1520px; height: 156px; background: var(--ink); color: var(--ground); display: flex; align-items: center; justify-content: center; gap: 30px; }
    #hk-band .gothic { font-size: ${kSize}px; padding-top: 8px; }
    .pip { display: block; width: 30px; height: 30px; border: 5px solid var(--ground); }
    #hk-pips { display: flex; gap: 10px; }
  `;
  const body = `
    <div id="hk-b"></div>
    <div id="hk-bdots" class="dots"></div>
    <div id="hk-a"></div>
    <div id="hk-adots" class="dots"></div>
    <div id="hk-slash"></div>
    <div id="hk-atext">
      <div class="label hk-meta">${esc(A.meta)}</div>
      ${A.lines.map((l, i) => `<div class="gothic mask" style="font-size:${aSizes[i]}px"><span id="hk-a${i}">${esc(l)}</span></div>`).join("\n      ")}
    </div>
    <div id="hk-btext">
      ${B.lines.map((l, i) => `<div class="gothic mask" style="font-size:${bSizes[i]}px"><span id="hk-b${i}">${esc(l)}</span></div>`).join("\n      ")}
      <div class="label hk-meta">${esc(B.meta)}</div>
    </div>
    <div id="hk-vs"><div id="hk-vs-d"></div><div id="hk-vs-t" class="gothic">VS</div></div>
    <div id="hk-band-wrap" data-layout-allow-overflow><div id="hk-band"><span class="gothic" id="hk-kick">${esc(kicker)}</span><span id="hk-pips">${pips}</span></div></div>
  `;
  // Frame 0 is the thumbnail: both names are already set; the VS lands and the names settle in the first beat.
  let script = `
      tl.fromTo("#hk-a", { clipPath: "polygon(0 0, 100% 0, 100% 700px, 0 980px)" }, { clipPath: "polygon(0 0, 100% 0, 100% 760px, 0 1040px)", duration: 0.6, ease: "expo.out" }, 0);
      tl.fromTo("#hk-slash", { scaleX: 0.55, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.55, ease: "expo.out" }, 0);
      tl.fromTo("#hk-atext", { x: -36 }, { x: 0, duration: 0.7, ease: "expo.out" }, 0);
      tl.fromTo("#hk-btext", { x: 36 }, { x: 0, duration: 0.7, ease: "expo.out" }, 0);
      tl.fromTo("#hk-vs", { scale: 1.35, rotation: -30 }, { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(1.5)" }, 0);
  `;
  if (tR != null) {
    script += `
      tl.to("#hk-vs", { scale: 0, rotation: 90, duration: 0.24, ease: "power3.in" }, ${r3(tR - 0.12)});
      tl.fromTo("#hk-band", { x: -1700 }, { x: 0, duration: 0.5, ease: "expo.out" }, ${r3(tR)});
      tl.fromTo("#hk-pips .pip", { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(2)", stagger: 0.07 }, ${r3(tR + 0.3)});
    `;
  }
  return sceneFile("hook", css, body, script);
}

// ---------- round ----------
function buildRound(c, tm, s) {
  const r = s.data,
    id = s.id,
    n = s.index + 1;
  const titleSize = gothicSize(r.title, SAFE.width - 200, 250);
  const lineAt = (l) => r3(l.start - s.start);
  const sideLines = { a: s.timedLines.find((l) => l.side === "a"), b: s.timedLines.find((l) => l.side === "b") };
  const point = s.timedLines.find((l) => l.beat === "point") ?? s.timedLines[s.timedLines.length - 1];
  const tPoint = lineAt(point);
  const winner = r.winner;
  const loser = winner === "a" ? "b" : winner === "b" ? "a" : null;
  const order = ["a", "b"];
  const top = { a: 694, b: 972 };

  const panel = (k) => {
    const sd = c.sides[k],
      l = sideLines[k];
    const board = l?.board ?? r.boards?.[k] ?? sd.short;
    const fit = fitPhrase(board, SAFE.width - 68 - 40, 120);
    const st = sideCss(k);
    return `
    <div class="panel" id="${id}-p${k}" style="top:${top[k]}px">
      <div class="panel-fill" style="background:${st.bg}"></div>
      <div class="panel-dots dots" style="color:${st.deep}"></div>
      <div class="panel-copy" style="color:${st.fg}">
        <div class="label panel-name">${esc(sd.short)}</div>
        ${fit.lines.map((t, i) => `<div class="gothic mask" style="font-size:${fit.size}px"><span id="${id}-p${k}-t${i}">${esc(t)}</span></div>`).join("")}
      </div>
      ${k === winner ? `<div class="stamp gothic" id="${id}-stamp" style="color:${st.bg}" data-layout-allow-overlap>Point</div>` : ""}
    </div>`;
  };

  const css = `
    #root { background: var(--ground); }
    #${id}-num { position: absolute; right: -60px; top: 250px; font-size: 1500px; color: var(--ink); opacity: 0.055; line-height: 0.8; }
    #${id}-head { position: absolute; left: ${SAFE.left}px; top: 380px; width: ${SAFE.width}px; height: 300px; color: var(--ink); }
    #${id}-label { font-size: 38px; }
    #${id}-title { font-size: ${titleSize}px; margin-top: 12px; white-space: nowrap; }
    #${id}-rule { position: absolute; left: 0; top: 14px; width: 120px; height: 8px; background: var(--ink); }
    #${id}-label { padding-left: 140px; }
    #${id}-icon { position: absolute; right: 0; top: 70px; width: 170px; height: 170px; color: var(--ink); }
  `;
  const body = `
    <div id="${id}-num" class="gothic" data-layout-ignore>${n}</div>
    <div id="${id}-head">
      <div id="${id}-rule"></div>
      <div id="${id}-label" class="label">Round ${n}</div>
      <div id="${id}-title" class="gothic mask"><span>${maskedLetters(`${id}-tt`, r.title)}</span></div>
      <div id="${id}-icon">${icon(r.icon, { stroke: 6 })}</div>
    </div>
    ${order.map(panel).join("\n")}
  `;
  const letters = [...r.title].map((ch, i) => (ch === " " ? null : `#${id}-tt-l${i}`)).filter(Boolean);
  let script = `
      tl.fromTo("#${id}-num", { yPercent: 12 }, { yPercent: 0, duration: 1.2, ease: "power2.out" }, 0);
      tl.fromTo("#${id}-rule", { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.4, ease: "expo.out" }, 0.12);
      tl.fromTo("#${id}-label", { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.35, ease: "expo.out" }, 0.18);
      tl.fromTo(${js(letters)}, { yPercent: 105 }, { yPercent: 0, duration: 0.5, ease: "expo.out", stagger: 0.035 }, 0.2);
      tl.fromTo("#${id}-icon", { scale: 0.4, rotation: -25, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: "back.out(1.7)" }, 0.38);
  `;
  for (const k of order) {
    const l = sideLines[k];
    const t0 = l ? Math.max(0.5, lineAt(l) - 0.06) : k === "a" ? 0.7 : 0.95;
    const fromX = k === "a" ? -1000 : 1000;
    script += `
      tl.fromTo("#${id}-p${k}", { x: ${fromX}, skewX: ${k === "a" ? -10 : 10} }, { x: 0, skewX: 0, duration: 0.5, ease: "expo.out" }, ${r3(t0)});
      tl.fromTo("#${id}-p${k} .mask > span", { yPercent: 110 }, { yPercent: 0, duration: 0.45, ease: "expo.out", stagger: 0.08 }, ${r3(t0 + 0.14)});
    `;
  }
  if (winner) {
    script += `
      tl.fromTo("#${id}-stamp", { scale: 2.4, rotation: -4, opacity: 0 }, { scale: 1, rotation: -9, opacity: 1, duration: 0.28, ease: "power4.in" }, ${r3(tPoint)});
      tl.fromTo("#${id}-p${winner}", { scale: 1 }, { scale: 1.035, duration: 0.09, ease: "power2.out", yoyo: true, repeat: 1 }, ${r3(tPoint + 0.27)});
    `;
    if (loser)
      script += `
      tl.to("#${id}-p${loser}", { opacity: 0.5, scale: 0.96, duration: 0.4, ease: "power2.inOut" }, ${r3(tPoint + 0.1)});
    `;
  }
  return sceneFile(id, css, body, script);
}

// ---------- scorebar (overlay across the rounds) ----------
function buildScorebar(c, tm) {
  const rounds = tm.scenes.filter((s) => s.kind === "round");
  const start = rounds[0].start;
  const N = rounds.length;
  const blockW = 270,
    gap = 14;
  const midW = SAFE.width - blockW * 2;
  const pip = Math.min(56, Math.floor((midW - 28 - (N - 1) * gap) / N));
  const pipsW = N * pip + (N - 1) * gap;
  let score = { a: 0, b: 0 };
  const events = [];
  rounds.forEach((s, i) => {
    const p = s.timedLines.find((l) => l.beat === "point") ?? s.timedLines[s.timedLines.length - 1];
    const w = s.data.winner;
    if (w === "a" || w === "b") score[w]++;
    events.push({ t: r3(p.start - start + 0.2), i, w, score: { ...score } });
  });
  const max = Math.max(score.a, score.b, 1);
  const digits = (k) =>
    Array.from({ length: max + 1 }, (_, v) => `<div class="sb-dg" id="sb-${k}${v}"${v ? ' style="opacity:0"' : ""}>${v}</div>`).join("");
  const css = `
    #sb-wrap { position: absolute; left: ${SAFE.left}px; top: ${SAFE.top}px; width: ${SAFE.width}px; height: 112px; }
    .sb-blk { position: absolute; top: 0; width: ${blockW}px; height: 112px; padding: 0 20px; display: flex; align-items: center; }
    #sb-a { left: 0; background: var(--a); color: var(--a-text); }
    #sb-b { right: 0; background: var(--b); color: var(--b-text); text-align: right; }
    .sb-name { font-size: 28px; letter-spacing: 0.06em; }
    .sb-win { position: absolute; top: 19px; width: 56px; height: 74px; overflow: hidden; }
    #sb-a .sb-win { right: 12px; } #sb-b .sb-win { left: 12px; }
    #sb-b { justify-content: flex-end; }
    .sb-col { position: absolute; left: 0; top: 0; width: 100%; }
    .sb-dg { position: absolute; left: 0; top: 0; width: 100%; height: 74px; font-family: var(--display); font-size: 84px; line-height: 84px; text-align: center; }
    #sb-mid { position: absolute; left: ${blockW}px; width: ${midW}px; top: 0; height: 112px; background: var(--ink); }
    #sb-pips { position: absolute; left: ${(midW - pipsW) / 2}px; top: ${(112 - pip) / 2}px; display: flex; gap: ${gap}px; }
    .sb-pip { position: relative; width: ${pip}px; height: ${pip}px; border: 4px solid var(--ground); }
    .sb-pf { position: absolute; inset: 4px; }
  `;
  const body = `
    <div id="sb-wrap">
      <div id="sb-mid"><div id="sb-pips">
        ${rounds.map((s, i) => `<div class="sb-pip"><div class="sb-pf" id="sb-pf${i}" style="background:${s.data.winner ? `var(--${s.data.winner})` : "var(--ground)"}"></div></div>`).join("")}
      </div></div>
      <div class="sb-blk" id="sb-a"><div class="label sb-name">${esc(c.sides.a.short)}</div><div class="sb-win"><div class="sb-col" id="sb-ca">${digits("a")}</div></div></div>
      <div class="sb-blk" id="sb-b"><div class="label sb-name">${esc(c.sides.b.short)}</div><div class="sb-win"><div class="sb-col" id="sb-cb">${digits("b")}</div></div></div>
    </div>
  `;
  let script = `
      tl.fromTo("#sb-wrap", { y: -200 }, { y: 0, duration: 0.55, ease: "expo.out" }, 0.3);
      tl.fromTo(".sb-pf", { scale: 0 }, { scale: 0, duration: 0.01 }, 0);
  `;
  for (const e of events) {
    script += `
      tl.fromTo("#sb-pf${e.i}", { scale: 0 }, { scale: 1, duration: 0.35, ease: "back.out(2.2)" }, ${e.t});
    `;
    if (e.w === "a" || e.w === "b")
      script += `
      tl.to("#sb-${e.w}${e.score[e.w] - 1}", { yPercent: -100, opacity: 0, duration: 0.25, ease: "power3.in" }, ${r3(e.t + 0.05)});
      tl.fromTo("#sb-${e.w}${e.score[e.w]}", { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.4, ease: "expo.out" }, ${r3(e.t + 0.2)});
      tl.to("#sb-${e.w}", { scaleY: 1.12, duration: 0.08, yoyo: true, repeat: 1, ease: "power2.out", transformOrigin: "50% 0%" }, ${r3(e.t + 0.04)});
    `;
  }
  return sceneFile("scorebar", css, body, script);
}

// ---------- wipes (overlay at every scene seam) ----------
function buildWipes(c, tm) {
  const seams = tm.scenes.slice(1).map((s) => s.start);
  const D = 0.8;
  const inkW = 2600,
    bandW = 200,
    edge = 26,
    W = inkW + bandW * 2 + edge * 2;
  const travel = W / 2 + 820;
  const css = `
    .wp-wrap { position: absolute; left: 540px; top: 960px; width: 0; height: 0; transform: rotate(14deg); }
    .wp { position: absolute; left: ${-W / 2}px; top: -1700px; width: ${W}px; height: 3400px; display: flex; }
    .wp i { display: block; height: 100%; }
  `;
  const body = seams
    .map((t, k) => {
      const next = tm.scenes[k + 1];
      // The band that leads carries the colour of what comes next.
      const lead = next.kind === "round" ? (k % 2 ? "b" : "a") : next.data?.winner ?? "a";
      const trail = lead === "a" ? "b" : "a";
      const dir = k % 2 ? -1 : 1;
      const bands = [
        `<i style="width:${bandW}px;background:var(--${lead})"></i>`,
        `<i style="width:${edge}px;background:var(--ink)"></i>`,
        `<i style="width:${inkW}px;background:var(--ground)"></i>`,
        `<i style="width:${edge}px;background:var(--ink)"></i>`,
        `<i style="width:${bandW}px;background:var(--${trail})"></i>`,
      ];
      if (dir < 0) bands.reverse();
      return `<div class="wp-wrap" data-layout-ignore><div class="wp" id="wp${k}">${bands.join("")}</div></div>`;
    })
    .join("\n    ");
  const script = seams
    .map((t, k) => {
      const dir = k % 2 ? -1 : 1; // 1: travels right to left
      return `tl.fromTo("#wp${k}", { x: ${dir * travel} }, { x: ${-dir * travel}, duration: ${D}, ease: "power2.inOut" }, ${r3(t - D / 2)});`;
    })
    .join("\n      ");
  return sceneFile("wipes", css, body, `      ${script}\n      tl.set({}, {}, ${tm.total});`);
}

// ---------- verdict ----------
function buildVerdict(c, tm, s) {
  const id = "vd";
  const at = (beat) => {
    const l = s.timedLines.find((x) => x.beat === beat);
    return l ? r3(l.start - s.start) : null;
  };
  const score = { a: 0, b: 0 };
  c.rounds.forEach((r) => (r.winner === "a" || r.winner === "b") && score[r.winner]++);
  const w = score.a === score.b ? null : score.a > score.b ? "a" : "b";
  const l = w === "a" ? "b" : "a";
  const tS = at("score") ?? 0.35,
    tN = at("nod"),
    tQ = at("question");
  const nodLine = s.timedLines.find((x) => x.beat === "nod");
  const nodSide = nodLine?.side ?? l;
  const winName = w ? c.sides[w].short : c.verdict.tieLabel ?? "Draw";
  const winSize = gothicSize(winName, SAFE.width, 210);
  const wFg = w ? `var(--${w}-text)` : "var(--ground)";
  const wBg = w ? `var(--${w})` : "var(--ink)";
  const question = c.verdict.question ?? s.timedLines[s.timedLines.length - 1]?.text ?? "";
  const qWords = wordsOf(question);
  const qSize = Math.min(160, gothicSize(question, SAFE.width * 2.7, 170));
  const N = c.rounds.length;
  const tileGap = 16,
    tileW = Math.floor((SAFE.width - (N - 1) * tileGap) / N);
  const nodFit = nodLine ? fitPhrase(nodLine.board ?? c.sides[nodSide].short, SAFE.width - 108, 120) : null;
  const first = score[w ?? "a"],
    second = score[w ? l : "b"];

  const css = `
    #root { background: var(--ground); }
    #vd-flood { position: absolute; inset: 0; background: ${wBg}; }
    #vd-flood .dots { color: ${w ? `var(--${w}-deep)` : "var(--ground)"}; opacity: 0.25; clip-path: polygon(0 70%, 100% 55%, 100% 100%, 0 100%); }
    #vd-score { position: absolute; left: ${SAFE.left}px; top: 300px; width: ${SAFE.width}px; color: ${wFg}; transform-origin: 0 0; }
    #vd-label { font-size: 44px; }
    #vd-nums { display: flex; align-items: flex-end; gap: 28px; height: 470px; margin-top: 10px; }
    .vd-n { font-size: 600px; line-height: 0.78; }
    #vd-dash { width: 90px; height: 22px; background: currentColor; margin-bottom: 200px; opacity: 0.6; }
    #vd-n2 { opacity: 0.55; }
    #vd-win { font-size: ${winSize}px; margin-top: 34px; }
    #vd-wins { display: inline-block; margin-top: 16px; background: var(--ink); color: var(--ground); font-size: 92px; padding: 10px 26px 0; }
    #vd-nod { position: absolute; left: ${SAFE.left}px; top: 900px; width: ${SAFE.width}px; height: 300px; }
    #vd-nod-fill { position: absolute; inset: 0; background: var(--${nodSide}); clip-path: polygon(0 0, 94% 0, 100% 24%, 100% 100%, 0 100%); }
    #vd-nod-copy { position: absolute; left: 40px; right: 40px; top: 36px; bottom: 30px; color: var(--${nodSide}-text); display: flex; flex-direction: column; justify-content: center; }
    #vd-nod-copy .label { font-size: 30px; margin-bottom: 16px; }
    #vd-q { position: absolute; inset: 0; background: var(--ground); }
    #vd-q .dots { color: var(--ink); opacity: 0.07; clip-path: polygon(0 0, 100% 0, 100% 14%, 0 30%); }
    #vd-qtext { position: absolute; left: ${SAFE.left}px; top: 330px; width: ${SAFE.width}px; color: var(--ink); font-size: ${qSize}px; }
    #vd-qtext .qw { display: inline-block; margin-right: 0.18em; }
    #vd-tiles { position: absolute; left: ${SAFE.left}px; top: 880px; width: ${SAFE.width}px; height: 220px; }
    .tile { width: ${tileW}px; height: 220px; }
    .tile .gothic { font-size: 74px; }
    .tile .label { font-size: 28px; letter-spacing: 0.06em; line-height: 1.1; }
    #vd-ring { position: absolute; top: -12px; left: -12px; width: ${tileW + 24}px; height: 244px; border: 8px solid var(--ink); }
    #vd-bubble { position: absolute; left: ${SAFE.left}px; top: 1140px; width: 120px; height: 120px; color: var(--ink); }
    .vd-dot { position: absolute; top: 34px; width: 13px; height: 13px; border-radius: 50%; background: var(--ink); }
  `;
  const tiles = c.rounds
    .map((r, i) => {
      const k = r.winner === "a" || r.winner === "b" ? r.winner : null;
      const bg = k ? `var(--${k})` : "var(--ink)";
      const fg = k ? `var(--${k}-text)` : "var(--ground)";
      return `<div class="tile" id="vd-t${i}" style="left:${i * (tileW + tileGap)}px;background:${bg};color:${fg}"><div class="gothic">${i + 1}</div><div class="label">${esc(r.title)}</div></div>`;
    })
    .join("");
  const body = `
    <div id="vd-flood"><div class="dots"></div></div>
    <div id="vd-score">
      <div id="vd-label" class="label">Final score</div>
      <div id="vd-nums"><div class="gothic vd-n" id="vd-n1">${first}</div><div id="vd-dash"></div><div class="gothic vd-n" id="vd-n2">${second}</div></div>
      <div class="gothic mask" id="vd-win"><span>${maskedLetters("vd-wl", winName)}</span></div>
      ${w ? `<div class="gothic" id="vd-wins">Wins</div>` : ""}
    </div>
    ${
      nodLine
        ? `<div id="vd-nod"><div id="vd-nod-fill"></div><div id="vd-nod-copy"><div class="label">${esc(c.sides[nodSide].short)}</div>${nodFit.lines
            .map((t, i) => `<div class="gothic mask" style="font-size:${nodFit.size}px"><span id="vd-nt${i}">${esc(t)}</span></div>`)
            .join("")}</div></div>`
        : ""
    }
    ${
      tQ != null
        ? `<div id="vd-q"><div class="dots"></div>
      <div id="vd-qtext" class="gothic">${qWords.map((q, i) => `<span class="qw" id="vd-qw${i}">${esc(q)}</span>`).join(" ")}</div>
      <div id="vd-tiles">${tiles}<div id="vd-ring"></div></div>
      <div id="vd-bubble">${icon("bubble", { stroke: 7 })}<i class="vd-dot" style="left:33px"></i><i class="vd-dot" style="left:54px"></i><i class="vd-dot" style="left:75px"></i></div>
    </div>`
        : ""
    }
  `;
  const winLetters = [...winName].map((ch, i) => (ch === " " ? null : `#vd-wl-l${i}`)).filter(Boolean);
  let script = `
      tl.fromTo("#vd-flood", { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, duration: 0.45, ease: "power2.inOut" }, ${r3(Math.max(0, tS - 0.3))});
      tl.fromTo("#vd-label", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.35, ease: "expo.out" }, ${r3(tS)});
      tl.fromTo("#vd-n1", { yPercent: -60, opacity: 0, scale: 1.25 }, { yPercent: 0, opacity: 1, scale: 1, duration: 0.42, ease: "expo.out" }, ${r3(tS + 0.05)});
      tl.fromTo("#vd-dash", { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: "expo.out" }, ${r3(tS + 0.25)});
      tl.fromTo("#vd-n2", { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 0.55, duration: 0.42, ease: "expo.out" }, ${r3(tS + 0.3)});
      tl.fromTo(${js(winLetters)}, { yPercent: 105 }, { yPercent: 0, duration: 0.5, ease: "expo.out", stagger: 0.04 }, ${r3(tS + 0.5)});
  `;
  if (w)
    script += `
      tl.fromTo("#vd-wins", { scale: 2.2, rotation: 8, opacity: 0 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.26, ease: "power4.in" }, ${r3(tS + 0.95)});
  `;
  if (nodLine)
    script += `
      tl.to("#vd-score", { scale: 0.66, y: -20, duration: 0.5, ease: "power3.inOut" }, ${r3(tN - 0.15)});
      tl.fromTo("#vd-nod", { x: 1000, skewX: 10 }, { x: 0, skewX: 0, duration: 0.5, ease: "expo.out" }, ${r3(tN)});
      tl.fromTo("#vd-nod .mask > span", { yPercent: 110 }, { yPercent: 0, duration: 0.45, ease: "expo.out", stagger: 0.08 }, ${r3(tN + 0.15)});
  `;
  if (tQ != null) {
    const end = s.duration;
    script += `
      tl.fromTo("#vd-q", { clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)", duration: 0.45, ease: "power3.inOut" }, ${r3(tQ - 0.25)});
      tl.set(["#vd-score", "#vd-flood"${nodLine ? ', "#vd-nod"' : ""}], { opacity: 0 }, ${r3(tQ + 0.25)});
      tl.fromTo(${js(qWords.map((_, i) => `#vd-qw${i}`))}, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.35, ease: "expo.out", stagger: 0.08 }, ${r3(tQ)});
      tl.fromTo("#vd-tiles .tile", { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.4, ease: "expo.out", stagger: 0.07 }, ${r3(tQ + 0.45)});
      tl.fromTo("#vd-ring", { opacity: 0 }, { opacity: 1, duration: 0.15 }, ${r3(tQ + 0.9)});
      tl.fromTo("#vd-bubble", { scale: 0, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.45, ease: "back.out(1.8)" }, ${r3(tQ + 0.7)});
    `;
    // The ring steps from tile to tile until the end: "which one?"
    let t = tQ + 1.25,
      i = 1;
    while (t < end - 0.2) {
      const idx = i % N;
      script += `      tl.to("#vd-ring", { x: ${idx * (tileW + tileGap)}, duration: 0.28, ease: "power3.inOut" }, ${r3(t)});\n`;
      t += 0.55;
      i++;
    }
    let d = tQ + 1.0,
      j = 0;
    while (d < end - 0.15) {
      script += `      tl.to(".vd-dot:nth-of-type(${(j % 3) + 1})", { y: -10, duration: 0.15, yoyo: true, repeat: 1, ease: "power2.out" }, ${r3(d)});\n`;
      d += 0.2;
      j++;
    }
  }
  return sceneFile("verdict", css, body, script);
}

// ---------- captions ----------
function buildCaptions(c, tm) {
  // Literal colours: GSAP interpolates hex, not var().
  const lineColour = (l) => {
    if (l.side === "a" || l.side === "b") return c.sides[l.side].color;
    if (l.beat === "point" && l.scene.kind === "round" && l.scene.data.winner) return c.sides[l.scene.data.winner].color;
    if (l.beat === "score") {
      const sc = { a: 0, b: 0 };
      c.rounds.forEach((r) => (r.winner === "a" || r.winner === "b") && sc[r.winner]++);
      if (sc.a !== sc.b) return c.sides[sc.a > sc.b ? "a" : "b"].color;
    }
    return c.theme.highlight;
  };
  const H = SAFE.captionBottom - SAFE.captionTop;
  const css = `
    #cap-box { position: absolute; left: ${SAFE.left - 20}px; width: ${SAFE.width + 40}px; top: ${SAFE.captionTop}px; height: ${H}px; }
    .cg { position: absolute; left: 0; right: 0; bottom: 0; text-align: center; }
    .cg-in { display: inline-block; }
    .cg-plate { font-family: var(--caption); font-weight: 900; font-size: 70px; line-height: 1.32; color: #FBF6EC;
      background: ${hexToRgba(c.theme.ink, 0.92)}; padding: 4px 16px 8px; border-radius: 10px;
      -webkit-box-decoration-break: clone; box-decoration-break: clone; }
    .cw { padding: 0 0.12em; border-radius: 8px; }
  `;
  const body = `<div id="cap-box">\n${tm.groups
    .map(
      (g, i) =>
        `      <div class="cg clip" id="cg${i}" data-start="${g.showAt}" data-duration="${r3(g.end - g.showAt)}" data-track-index="0"><div class="cg-in" id="cg${i}-in"><span class="cg-plate">${g.words
          .map((w, j) => `<span class="cw" id="cg${i}-w${j}">${esc(w.text)}</span>`)
          .join(" ")}</span></div></div>`,
    )
    .join("\n")}\n    </div>`;
  let script = "";
  tm.groups.forEach((g, i) => {
    const col = lineColour(g.line);
    // A group that follows another inside the same line swaps in place; the first of a line pops up.
    const firstOfLine = i === 0 || tm.groups[i - 1].lineIndex !== g.lineIndex;
    script += firstOfLine
      ? `      tl.fromTo("#cg${i}-in", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.16, ease: "power3.out" }, ${g.showAt});\n`
      : `      tl.fromTo("#cg${i}-in", { opacity: 0.4 }, { opacity: 1, duration: 0.08, ease: "none" }, ${g.showAt});\n`;
    g.words.forEach((w, j) => {
      script += `      tl.fromTo("#cg${i}-w${j}", { backgroundColor: "rgba(0,0,0,0)" }, { backgroundColor: "${col}", duration: 0.06, ease: "none" }, ${w.start});\n`;
      if (j < g.words.length - 1) script += `      tl.to("#cg${i}-w${j}", { backgroundColor: "rgba(0,0,0,0)", duration: 0.06, ease: "none" }, ${r3(g.words[j + 1].start)});\n`;
    });
  });
  script += `      tl.set({}, {}, ${tm.total});\n`;
  return sceneFile("captions", css, body, script);
}

// ---------- root ----------
function buildIndex(c, tm) {
  const { width, height, fps } = c.format;
  const rounds = tm.scenes.filter((s) => s.kind === "round");
  const sbStart = rounds[0].start,
    sbEnd = tm.scenes.find((s) => s.kind === "verdict").start;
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
    <!-- Generated by src/build.mjs from ${esc(c.__source ?? "content.json")}. Edit the content file, not this file. -->
    <div id="root" data-composition-id="main" data-start="0" data-duration="${tm.total}" data-width="${width}" data-height="${height}" data-fps="${fps}">
${tm.scenes.map((s) => host(s.id, s.start, s.duration, 1, "graphics", 1)).join("\n")}
${host("scorebar", sbStart, sbEnd - sbStart, 2, "graphics", 5)}
${host("wipes", 0, tm.total, 3, "graphics", 8)}
${host("captions", 0, tm.total, 4, "captions", 10)}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`;
}

// ---------- validate + write ----------
export function validate(c) {
  const errs = [];
  if (!c.id || !/^[a-z0-9-]+$/.test(c.id)) errs.push("id: lowercase letters, digits and dashes");
  for (const k of ["a", "b"]) {
    const s = c.sides?.[k];
    if (!s) errs.push(`sides.${k} missing`);
    else for (const f of ["name", "short", "lines", "meta", "color", "deep", "text"]) if (s[f] == null) errs.push(`sides.${k}.${f} missing`);
  }
  if (!c.hook?.lines?.length) errs.push("hook.lines missing");
  if (!c.rounds?.length) errs.push("rounds missing");
  (c.rounds ?? []).forEach((r, i) => {
    if (!r.title) errs.push(`rounds[${i}].title missing`);
    if (!r.lines?.length) errs.push(`rounds[${i}].lines missing`);
    if (r.winner && !["a", "b"].includes(r.winner)) errs.push(`rounds[${i}].winner must be "a", "b" or absent`);
  });
  if (!c.verdict?.lines?.length) errs.push("verdict.lines missing");
  const all = JSON.stringify(c);
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(all)) errs.push("emoji found: this machine has no emoji font, they render as boxes");
  if (errs.length) throw new Error("content file problems:\n  - " + errs.join("\n  - "));
}

export function build(content, { projectRoot, outDir }) {
  // "kind": "news" selects the news-explainer format (src/news/); anything else is the versus format below.
  if (content.kind === "news") return buildNews(content, { projectRoot, outDir });
  const c = structuredClone(content);
  c.format = { width: 1080, height: 1920, fps: 30, ...c.format };
  c.theme = { ground: "#ECE2CD", ink: "#16120E", highlight: "#C8901E", ...c.theme };
  validate(c);
  const tm = computeTiming(c);
  fs.rmSync(path.join(outDir, "compositions"), { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, "compositions"), { recursive: true });
  fs.mkdirSync(path.join(outDir, "assets/vendor"), { recursive: true });
  fs.copyFileSync(path.join(projectRoot, "vendor/gsap.min.js"), path.join(outDir, "assets/vendor/gsap.min.js"));
  const files = {
    "index.html": buildIndex(c, tm),
    "compositions/hook.html": buildHook(c, tm, tm.scenes[0]),
    "compositions/scorebar.html": buildScorebar(c, tm),
    "compositions/wipes.html": buildWipes(c, tm),
    "compositions/captions.html": buildCaptions(c, tm),
    "compositions/verdict.html": buildVerdict(c, tm, tm.scenes[tm.scenes.length - 1]),
  };
  tm.scenes.filter((s) => s.kind === "round").forEach((s) => (files[`compositions/${s.id}.html`] = buildRound(c, tm, s)));
  for (const [f, txt] of Object.entries(files)) fs.writeFileSync(path.join(outDir, f), txt);
  fs.writeFileSync(
    path.join(outDir, "hyperframes.json"),
    JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, authoringSkill: "hyperframes" }, null, 2),
  );
  const timing = {
    total: tm.total,
    fps: tm.fps,
    scenes: tm.scenes.map((s) => ({ id: s.id, start: s.start, end: s.end, lines: s.timedLines.map((l) => ({ text: l.text, start: l.start, end: l.end, words: l.words.length })) })),
    captions: tm.groups.map((g) => ({ text: g.words.map((w) => w.text).join(" "), start: g.showAt, end: g.end })),
  };
  fs.writeFileSync(path.join(outDir, "timing.json"), JSON.stringify(timing, null, 2));
  return { timing, words: tm.scenes.reduce((n, s) => n + s.timedLines.reduce((m, l) => m + l.words.length, 0), 0) };
}
