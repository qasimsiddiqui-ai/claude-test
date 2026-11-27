// Scene types of the news format. Each takes a context and returns { css, body, script }.
// Layout: the frame is 1080x1920. Scenes draw between y = TOP and y = BOTTOM; the band below
// (subtitles at y 1470-1610, then the platform's own UI) belongs to the overlays.
import { esc, hl, plain, r3, fitLine, fitBlock, wrap } from "./text.mjs";
import { art, icon, chart, labelledChart } from "./art.mjs";

export const TOP = 262; // below the header strip
export const BOTTOM = 1440; // above the subtitle band
const L = 72; // side margin
const W = 1080 - 2 * L; // content width (936)
const js = (v) => JSON.stringify(v);

// ---------- shared pieces ----------

// A photo as a designed card: cropped, slow push-in on an inner wrapper, optional shade and tag.
// img: { src, focus, tag, caption, tagAt: "tl"|"tr"|"bl"|"br", shade: false (no dark gradient, e.g. a light logo card) }
function imageCard(ctx, key, img, box, { radius = 30, clip = "", shade = true, cls = "" } = {}) {
  const id = `${ctx.id}-${key}`;
  const tagPos = { tl: "left:24px;top:24px", tr: "right:24px;top:24px", bl: "left:24px;bottom:24px", br: "right:24px;bottom:24px" }[img.tagAt ?? "bl"];
  const tag =
    img.tag || img.caption
      ? `<div class="tag f-mono" style="${tagPos}">${img.tag ? `<b>${esc(img.tag)}</b>` : ""}${img.caption ? `<span>${esc(img.caption)}</span>` : ""}</div>`
      : "";
  return `<div class="card ${ctx.o} ${cls}" id="${id}" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;border-radius:${radius}px;${clip ? `clip-path:${clip};` : ""}">
      <div class="push" id="${id}-push"><img src="${ctx.media(img.src)}" alt="" style="object-position:${img.focus ?? "50% 50%"}"></div>
      ${shade && img.shade !== false ? `<div class="shade"></div>` : ""}${tag}
    </div>`;
}
// Slow push-in across the whole scene: the image keeps moving under still type.
const pushIn = (ctx, key, from = 1.0, to = 1.08) =>
  `tl.fromTo("#${ctx.id}-${key}-push", { scale: ${from} }, { scale: ${to}, duration: ${ctx.dur}, ease: "none" }, 0);`;

function eyebrow(ctx, text, y, right = "") {
  if (!text && !right) return "";
  return `<div class="eyebrow f-mono ${ctx.o}" id="${ctx.id}-eb" style="top:${y}px"><i id="${ctx.id}-eb-bar"></i><span id="${ctx.id}-eb-t">${esc(text ?? "")}</span>${
    right ? `<em class="eb-right">${esc(right)}</em>` : ""
  }</div>`;
}
const eyebrowIn = (ctx, t = 0.05) =>
  `tl.fromTo("#${ctx.id}-eb-bar", { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.45, ease: "expo.out" }, ${t});
      tl.fromTo("#${ctx.id}-eb-t", { opacity: 0, x: -16 }, { opacity: 1, x: 0, duration: 0.4, ease: "expo.out" }, ${r3(t + 0.1)});`;

// Lines of big type, each in a mask so it can rise into place.
function headLines(ctx, key, lines, size, { x = L, y, width = W, color = "var(--ink)", cls = "f-head" } = {}) {
  return `<div class="${cls} ${ctx.o}" id="${ctx.id}-${key}" style="position:absolute;left:${x}px;top:${y}px;width:${width}px;font-size:${size}px;color:${color}">
      ${lines.map((l, i) => `<div class="mask"><span id="${ctx.id}-${key}-${i}">${hl(l)}</span></div>`).join("")}
    </div>`;
}
const riseLines = (ctx, key, n, t, stagger = 0.09) =>
  `tl.fromTo(${js(Array.from({ length: n }, (_, i) => `#${ctx.id}-${key}-${i}`))}, { yPercent: 108 }, { yPercent: 0, duration: 0.6, ease: "expo.out", stagger: ${stagger} }, ${r3(t)});`;

// A flag (cropped to fill) or a logo (whole, on a dark plate, wider and shorter than a flag).
// badge: "file" or { src, logo: true }; a file name containing "logo" counts as a logo.
function flagBadge(ctx, key, badge, box) {
  const src = typeof badge === "string" ? badge : badge.src;
  const logo = badge.logo ?? /logo/i.test(src);
  if (logo) {
    const w = Math.max(box.w, 300),
      h = 96;
    box = { x: box.x + box.w - w, y: box.y + box.h - h, w, h };
  }
  return `<div class="flagbadge ${logo ? "logo" : ""} ${ctx.o}" id="${ctx.id}-${key}" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px"><img src="${ctx.media(src)}" alt=""></div>`;
}

// A fact row: optional flag or icon, small label, value.
function factRows(ctx, facts, { x, y, w, rowH }) {
  return facts
    .map((f, i) => {
      const lead = f.flag
        ? `<div class="fact-ic flag"><img src="${ctx.media(f.flag)}" alt=""></div>`
        : f.icon
          ? `<div class="fact-ic">${icon(f.icon, 6)}</div>`
          : `<div class="fact-ic dot"></div>`;
      return `<div class="fact ${ctx.o}" id="${ctx.id}-f${i}" style="left:${x}px;top:${y + i * rowH}px;width:${w}px;height:${rowH - 14}px">${lead}<div class="fact-tx"><div class="f-mono k">${esc(f.k ?? "")}</div><div class="v">${hl(f.v ?? "")}</div></div></div>`;
    })
    .join("\n");
}
const factsIn = (ctx, facts, dflt) =>
  facts
    .map((f, i) => `tl.fromTo("#${ctx.id}-f${i}", { opacity: 0, x: -40 }, { opacity: 1, x: 0, duration: 0.5, ease: "expo.out" }, ${r3(ctx.at(f, dflt + i * 0.18))});`)
    .join("\n      ");

// ---------- headline: big title over a hero image ----------
// { image, kicker, title: [lines] | "text", badge }
function headline(ctx) {
  const d = ctx.d;
  const lines = Array.isArray(d.title) ? d.title : fitBlock(d.title, W, 3, 150, 60, { caps: true }).lines;
  const size = Math.min(d.titleSize ?? 150, ...lines.map((l) => fitLine(l, W, 150, 60, { caps: true })));
  const lh = Math.round(size * 0.98);
  const titleTop = BOTTOM - lines.length * lh - 4;
  const kickerTop = titleTop - 62;
  const imgH = kickerTop - 40 - TOP + 26;
  const imgTop = TOP - 26;
  const badge = d.badge ? flagBadge(ctx, "flag", d.badge, { x: 1080 - L - 186, y: imgTop + imgH - 150, w: 186, h: 124 }) : "";
  const body = `
    ${imageCard(ctx, "img", { tagAt: "tr", ...d.image }, { x: 0, y: imgTop, w: 1080, h: imgH }, { radius: 0, clip: "polygon(0 0, 100% 0, 100% 84%, 0 100%)" })}
    ${badge}
    ${eyebrow(ctx, d.kicker, kickerTop)}
    ${headLines(ctx, "title", lines, size, { y: titleTop })}
    <div class="${ctx.o} hl-bar" id="${ctx.id}-bar" style="left:${L}px;top:${titleTop + lines.length * lh + 16}px;width:${Math.min(W, 260)}px"></div>
  `;
  // Frame 0 is the thumbnail: the title is already set; the image settles and the badge lands.
  const script = `
      ${pushIn(ctx, "img", 1.12, 1.0)}
      tl.fromTo("#${ctx.id}-img", { clipPath: "polygon(0 0, 100% 0, 100% 70%, 0 86%)" }, { clipPath: "polygon(0 0, 100% 0, 100% 84%, 0 100%)", duration: 0.9, ease: "expo.out" }, 0);
      ${d.badge ? `tl.fromTo("#${ctx.id}-flag", { scale: 0.4, rotation: -14 }, { scale: 1, rotation: -4, duration: 0.6, ease: "back.out(1.6)" }, 0.25);` : ""}
      ${eyebrowIn(ctx, 0.1)}
      tl.fromTo("#${ctx.id}-bar", { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.6, ease: "expo.out" }, 0.35);
  `;
  return { body, script };
}

// ---------- profile: a person, by photo or by illustration ----------
// { image | illustration, note, badge, eyebrow, name: [lines], tags: [{k, v, line?}] }
function profile(ctx) {
  const d = ctx.d;
  const D = 600,
    px = (1080 - D) / 2,
    py = TOP + 10;
  const nameLines = Array.isArray(d.name) ? d.name : [d.name];
  const nSize = Math.min(118, ...nameLines.map((l) => fitLine(l, W, 118, 60, { caps: true })));
  const nlh = Math.round(nSize * 0.98);
  const tags = d.tags ?? [];
  const cols = 2,
    rows = Math.ceil(tags.length / cols),
    tagH = 98,
    gap = 16;
  const tagsTop = BOTTOM - rows * tagH - (rows - 1) * gap;
  const nameTop = tagsTop - 30 - nameLines.length * nlh;
  const ebTop = nameTop - 52;
  const portrait = d.image
    ? `<img src="${ctx.media(d.image.src)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${d.image.focus ?? "50% 30%"}">`
    : `<div id="${ctx.id}-fig" style="position:absolute;left:${D * 0.1}px;top:${D * 0.2}px;width:${D * 0.8}px;height:${D * 0.84}px">${art(d.illustration ?? "astronaut-plain", ctx.th)}</div>`;
  const tagHtml = tags
    .map((t, i) => {
      const x = L + (i % cols) * ((W - gap) / cols + gap),
        y = tagsTop + Math.floor(i / cols) * (tagH + gap);
      return `<div class="chip ${ctx.o}" id="${ctx.id}-t${i}" style="left:${x}px;top:${y}px;width:${(W - gap) / cols}px;height:${tagH}px"><div class="f-mono k">${esc(t.k)}</div><div class="v">${hl(t.v)}</div></div>`;
    })
    .join("\n    ");
  const body = `
    <div class="${ctx.o}" id="${ctx.id}-orbit" data-layout-ignore style="position:absolute;left:${px - 150}px;top:${py - 150}px;width:${D + 300}px;height:${D + 300}px">
      <svg viewBox="0 0 900 900" width="900" height="900"><ellipse cx="450" cy="450" rx="430" ry="150" fill="none" stroke="var(--accent)" stroke-opacity="0.45" stroke-width="3" stroke-dasharray="2 14" stroke-linecap="round" transform="rotate(-24 450 450)"/>
      <circle cx="450" cy="450" r="${D / 2 + 34}" fill="none" stroke="var(--ink)" stroke-opacity="0.12" stroke-width="2"/></svg>
    </div>
    <div class="${ctx.o}" id="${ctx.id}-port" style="position:absolute;left:${px}px;top:${py}px;width:${D}px;height:${D}px;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 38%, var(--accent-deep) 0%, var(--panel) 62%, var(--bg) 100%);box-shadow:0 0 0 10px rgba(255,255,255,0.05), 0 40px 90px rgba(0,0,0,0.55)">
      <div class="starfill"></div>
      ${portrait}
    </div>
    ${d.note ? `<div class="tag f-mono ${ctx.o}" id="${ctx.id}-note" style="left:${px + D / 2 - 120}px;top:${py + D - 34}px;width:240px;justify-content:center">${esc(d.note)}</div>` : ""}
    ${d.badge ? flagBadge(ctx, "flag", d.badge, { x: px + D - 150, y: py + 30, w: 168, h: 112 }) : ""}
    ${eyebrow(ctx, d.eyebrow, ebTop)}
    ${headLines(ctx, "name", nameLines, nSize, { y: nameTop })}
    ${tagHtml}
  `;
  const script = `
      tl.fromTo("#${ctx.id}-port", { scale: 0.86, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, ease: "expo.out" }, 0);
      tl.fromTo("#${ctx.id}-orbit", { rotation: -8, opacity: 0 }, { rotation: 10, opacity: 1, duration: ${ctx.dur}, ease: "none" }, 0);
      ${d.image ? "" : `tl.fromTo("#${ctx.id}-fig", { y: 90 }, { y: 0, duration: 0.9, ease: "expo.out" }, 0.1);`}
      ${d.badge ? `tl.fromTo("#${ctx.id}-flag", { scale: 0.3, rotation: 18 }, { scale: 1, rotation: 6, duration: 0.55, ease: "back.out(1.7)" }, 0.45);` : ""}
      ${d.note ? `tl.fromTo("#${ctx.id}-note", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }, 0.6);` : ""}
      ${eyebrowIn(ctx, 0.15)}
      ${riseLines(ctx, "name", nameLines.length, 0.2)}
      ${tags.map((t, i) => `tl.fromTo("#${ctx.id}-t${i}", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" }, ${r3(ctx.at(t, 0.55 + i * 0.12))});`).join("\n      ")}
  `;
  return { body, script };
}

// ---------- photo: a photo card with caption, plus a cut-out, fact rows or illustrated cards ----------
// { eyebrow, source, image, cutout?, facts?: [{k, v, flag?, icon?, line?}], cards?: [{art, title, text, line?}] }
function photo(ctx) {
  const d = ctx.d;
  const facts = d.facts ?? [],
    cards = d.cards ?? [];
  let body = eyebrow(ctx, d.eyebrow, TOP, d.source);
  let script = eyebrowIn(ctx, 0.05);
  const top = TOP + 58;
  if (d.cutout) {
    // Left column: photo card over fact rows. Right: the cut-out, rising.
    const cutW = d.cutout.width ?? 240,
      cutX = 1080 - L - cutW + 10;
    const colW = cutX - L - 40;
    const rowH = 112;
    const factsTop = BOTTOM - facts.length * rowH + 14;
    const cardH = factsTop - 34 - top;
    body += `
    <div class="${ctx.o}" id="${ctx.id}-glow" data-layout-ignore style="position:absolute;left:${cutX - 160}px;top:${top + 80}px;width:${cutW + 320}px;height:${BOTTOM - top}px;background:radial-gradient(ellipse at 50% 60%, rgba(255,255,255,0.13), rgba(255,255,255,0) 65%)"></div>
    <div class="${ctx.o}" id="${ctx.id}-cut" style="position:absolute;left:${cutX}px;top:${top + 40}px;width:${cutW}px;height:${BOTTOM - top - 40}px"><div id="${ctx.id}-cut-in" style="position:absolute;inset:0"><img src="${ctx.media(d.cutout.src)}" alt="" style="width:100%;height:100%;object-fit:contain;object-position:50% 100%"></div></div>
    ${d.cutout.tag || d.cutout.caption ? `<div class="tag f-mono ${ctx.o} vtag" id="${ctx.id}-cut-tag" style="right:${L - 10}px;top:${top}px">${d.cutout.tag ? `<b>${esc(d.cutout.tag)}</b>` : ""}<span>${esc(d.cutout.caption ?? "")}</span></div>` : ""}
    ${imageCard(ctx, "img", d.image, { x: L, y: top, w: colW, h: cardH })}
    ${factRows(ctx, facts, { x: L, y: factsTop, w: colW, rowH })}
    `;
    script += `
      tl.fromTo("#${ctx.id}-cut-in", { y: 260 }, { y: 0, duration: ${r3(Math.min(2.2, ctx.dur))}, ease: "power3.out" }, 0);
      tl.fromTo("#${ctx.id}-cut", { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0);
      tl.fromTo("#${ctx.id}-glow", { opacity: 0 }, { opacity: 1, duration: 1.0, ease: "power2.out" }, 0.2);
      ${d.cutout.tag || d.cutout.caption ? `tl.fromTo("#${ctx.id}-cut-tag", { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }, 0.5);` : ""}
      tl.fromTo("#${ctx.id}-img", { clipPath: "inset(100% 0% 0% 0% round 30px)" }, { clipPath: "inset(0% 0% 0% 0% round 30px)", duration: 0.75, ease: "expo.out" }, 0.08);
      ${pushIn(ctx, "img", 1.14, 1.02)}
      ${factsIn(ctx, facts, 0.45)}
    `;
    return { body, script };
  }
  // Stacked: wide photo card on top, then cards or fact rows below.
  const below = cards.length ? 560 : facts.length * 112;
  const cardH = BOTTOM - below - 30 - top;
  body += imageCard(ctx, "img", d.image, { x: L, y: top, w: W, h: cardH });
  script += `
      tl.fromTo("#${ctx.id}-img", { clipPath: "inset(0% 100% 0% 0% round 30px)" }, { clipPath: "inset(0% 0% 0% 0% round 30px)", duration: 0.7, ease: "expo.out" }, 0);
      ${pushIn(ctx, "img", 1.0, 1.1)}
  `;
  if (cards.length) {
    const gap = 24,
      cw = (W - gap * (cards.length - 1)) / cards.length,
      ct = BOTTOM - below;
    cards.forEach((k, i) => {
      const t = fitBlock(k.text ?? "", cw - 76, 2, 32, 24, { weight: 400 });
      body += `
    <div class="ncard ${ctx.o}" id="${ctx.id}-c${i}" style="left:${L + i * (cw + gap)}px;top:${ct}px;width:${cw}px;height:${below}px">
      <div class="ncard-art" id="${ctx.id}-c${i}-art">${k.image ? `<img src="${ctx.media(k.image)}" alt="" style="width:100%;height:100%;object-fit:contain">` : art(k.art ?? "flask", ctx.th)}</div>
      <div class="ncard-t">${hl(k.title ?? "")}</div>
      <div class="ncard-x" style="font-size:${t.size}px">${t.lines.map(hl).join("<br>")}</div>
    </div>`;
      const at = ctx.at(k, 0.6 + i * 0.25);
      script += `
      tl.fromTo("#${ctx.id}-c${i}", { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.6, ease: "expo.out" }, ${r3(at)});
      tl.fromTo("#${ctx.id}-c${i}-art", { scale: 0.6, rotation: -6 }, { scale: 1, rotation: 0, duration: 0.7, ease: "back.out(1.5)" }, ${r3(at + 0.1)});`;
    });
  } else {
    body += factRows(ctx, facts, { x: L, y: BOTTOM - below + 14, w: W, rowH: 112 });
    script += factsIn(ctx, facts, 0.5);
  }
  return { body, script };
}

// ---------- timeline: dated events down a spine ----------
// { eyebrow, source, backdrop?, events: [{time, title, sub, icon, highlight, line?, at?}] }
function timeline(ctx) {
  const d = ctx.d;
  const ev = d.events;
  const top = TOP + 70,
    gap = 26;
  const h = Math.min(330, (BOTTOM - top - gap * (ev.length - 1)) / ev.length);
  const used = ev.length * h + gap * (ev.length - 1);
  const y0 = top + (BOTTOM - top - used) / 2;
  const spineX = L + 26,
    cardX = L + 84,
    cardW = 1080 - L - cardX;
  const nodeY = (i) => y0 + i * (h + gap) + h / 2;
  let body = backdrop(ctx) + eyebrow(ctx, d.eyebrow, TOP, d.source);
  body += `
    <div class="${ctx.o}" id="${ctx.id}-spine-bg" style="position:absolute;left:${spineX - 3}px;top:${nodeY(0)}px;width:6px;height:${nodeY(ev.length - 1) - nodeY(0)}px;background:rgba(255,255,255,0.12);border-radius:3px"></div>
    <div class="${ctx.o}" id="${ctx.id}-spine" style="position:absolute;left:${spineX - 3}px;top:${nodeY(0)}px;width:6px;height:${nodeY(ev.length - 1) - nodeY(0)}px;background:var(--accent);border-radius:3px"></div>`;
  let script = eyebrowIn(ctx, 0.05);
  script += `\n      tl.set("#${ctx.id}-spine", { scaleY: 0, transformOrigin: "50% 0%" }, 0);`;
  ev.forEach((e, i) => {
    const y = y0 + i * (h + gap);
    const timeSize = fitLine(e.time, cardW - 250, 84, 44, { caps: true });
    const titleFit = fitBlock(e.title ?? "", cardW - 250, 2, 46, 30, { weight: 800 });
    body += `
    <div class="tl-card ${ctx.o}" id="${ctx.id}-e${i}" style="left:${cardX}px;top:${y}px;width:${cardW}px;height:${h}px">
      ${e.highlight ? `<div class="tl-glow" id="${ctx.id}-e${i}-glow"></div>` : ""}
      <div class="f-head tl-time" id="${ctx.id}-e${i}-time" style="font-size:${timeSize}px">${hl(e.time)}</div>
      <div class="tl-title" style="font-size:${titleFit.size}px">${titleFit.lines.map(hl).join("<br>")}</div>
      ${e.sub ? `<div class="f-mono tl-sub">${esc(e.sub)}</div>` : ""}
      ${e.icon ? `<div class="tl-icon" id="${ctx.id}-e${i}-ic">${icon(e.icon, 5)}</div>` : ""}
    </div>
    <div class="tl-node ${ctx.o}" id="${ctx.id}-n${i}" style="left:${spineX - 22}px;top:${nodeY(i) - 22}px"><i id="${ctx.id}-n${i}-in"></i></div>`;
    const at = ctx.at(e, 0.3 + i * 0.9);
    script += `
      tl.fromTo("#${ctx.id}-n${i}", { scale: 0 }, { scale: 1, duration: 0.4, ease: "back.out(2)" }, ${r3(at)});
      tl.fromTo("#${ctx.id}-n${i}-in", { scale: 0 }, { scale: 1, duration: 0.3, ease: "expo.out" }, ${r3(at + 0.2)});
      tl.fromTo("#${ctx.id}-e${i}", { opacity: 0, x: 80 }, { opacity: 1, x: 0, duration: 0.6, ease: "expo.out" }, ${r3(at + 0.05)});
      ${e.icon ? `tl.fromTo("#${ctx.id}-e${i}-ic", { scale: 0.5, rotation: -20, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.6, ease: "back.out(1.6)" }, ${r3(at + 0.2)});` : ""}`;
    if (e.highlight) {
      // The key event lights up when its line is said: { "highlight": { "line": n } }, or true for when it appears.
      const th = ctx.at(e.highlight === true ? null : e.highlight, at + 0.6);
      script += `
      tl.fromTo("#${ctx.id}-e${i}-glow", { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, ${r3(th)});
      tl.fromTo(["#${ctx.id}-e${i}-time", "#${ctx.id}-e${i}-ic"], { color: "${ctx.th.accent}" }, { color: "${ctx.th.warm}", duration: 0.4, ease: "power2.out" }, ${r3(th)});
      tl.fromTo("#${ctx.id}-e${i}", { scale: 1 }, { scale: 1.035, duration: 0.18, ease: "power2.out", yoyo: true, repeat: 1 }, ${r3(th)});`;
    }
    if (i > 0) script += `\n      tl.to("#${ctx.id}-spine", { scaleY: ${r3(i / (ev.length - 1))}, duration: 0.5, ease: "power2.inOut" }, ${r3(at - 0.35)});`;
  });
  return { body, script };
}

// A full-frame image behind a scene, turned monochrome in the theme colour by blend modes.
function backdrop(ctx) {
  const b = ctx.d.backdrop;
  if (!b) return "";
  // "treated": true means the image file already carries its colour treatment: no blend modes or masks
  // (they are slow on the software GPU this renders on).
  return `<div class="duo ${b.treated ? "treated" : ""} ${ctx.o}" id="${ctx.id}-bd" data-layout-ignore><div id="${ctx.id}-bd-push" style="position:absolute;inset:0"><img src="${ctx.media(b.src)}" alt="" style="object-position:${b.focus ?? "50% 50%"};opacity:${b.opacity ?? 0.4}"></div><div class="duo-fade"></div></div>`;
}
const backdropIn = (ctx) => (ctx.d.backdrop ? `tl.fromTo("#${ctx.id}-bd-push", { scale: 1.15 }, { scale: 1.02, duration: ${ctx.dur}, ease: "none" }, 0);` : "");

// ---------- stat: one big number, with an illustration or a chart ----------
// { eyebrow, source, value: "100+", valueSize, label, sub, art | image | dots | chart, backdrop? }
// chart: {points, from, to, caption} (direction only), or {points: [{v, label, value, pos, ref, line?}], axis, caption} (to scale, labelled)
// dots: {count, on, cols, label, line?}: a grid of dots, `on` of them lit (e.g. 80 of 100)
function stat(ctx) {
  const d = ctx.d;
  const vSize = fitLine(d.value, W, d.valueSize ?? 330, 120, { caps: true });
  const vTop = TOP + 40;
  const lFit = fitBlock(d.label ?? "", W, 2, 96, 50, { caps: true });
  const lTop = vTop + Math.round(vSize * 0.9) + 8;
  const llh = Math.round(lFit.size * 0.98);
  const sFit = fitBlock(d.sub ?? "", W, 2, 38, 28, { weight: 400 });
  const sTop = lTop + lFit.lines.length * llh + 16;
  const pTop = sTop + (d.sub ? sFit.lines.length * Math.round(sFit.size * 1.25) : 0) + 34;
  const pH = BOTTOM - pTop;
  const m = String(d.value).match(/^([^0-9]*)([0-9][0-9,.]*)(.*)$/);
  let body = backdrop(ctx) + eyebrow(ctx, d.eyebrow, TOP, d.source);
  body += `
    <div class="f-head ${ctx.o}" id="${ctx.id}-val" style="position:absolute;left:${L}px;top:${vTop}px;width:${W}px;font-size:${vSize}px;line-height:0.9;color:var(--accent)">${
      m ? `${esc(m[1])}<span id="${ctx.id}-num">${esc(m[2])}</span>${esc(m[3])}` : esc(d.value)
    }</div>
    ${headLines(ctx, "lab", lFit.lines, lFit.size, { y: lTop })}
    ${d.sub ? `<div class="sub-copy ${ctx.o}" id="${ctx.id}-sub" style="left:${L}px;top:${sTop}px;width:${W}px;font-size:${sFit.size}px">${sFit.lines.map(hl).join("<br>")}</div>` : ""}
  `;
  let script = backdropIn(ctx) + eyebrowIn(ctx, 0.05);
  script += `
      tl.fromTo("#${ctx.id}-val", { opacity: 0, scale: 0.8, transformOrigin: "0% 60%" }, { opacity: 1, scale: 1, duration: 0.7, ease: "expo.out" }, 0.1);
      ${riseLines(ctx, "lab", lFit.lines.length, 0.15)}
      ${d.sub ? `tl.fromTo("#${ctx.id}-sub", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" }, 0.25);` : ""}`;
  if (m) {
    const target = parseFloat(m[2].replace(/,/g, ""));
    const dec = (m[2].split(".")[1] ?? "").length;
    const comma = m[2].includes(",");
    script += `
      (function () {
        const el = document.getElementById("${ctx.id}-num"), o = { v: 0 };
        const fmt = (v) => { const s = v.toFixed(${dec}); return ${comma} ? Number(s).toLocaleString("en-US", { minimumFractionDigits: ${dec}, maximumFractionDigits: ${dec} }) : s; };
        tl.fromTo(o, { v: 0 }, { v: ${target}, duration: 1.0, ease: "power3.out", onUpdate: () => { el.textContent = fmt(o.v); } }, 0.1);
      })();`;
  }
  if (d.chart?.axis) {
    // To-scale chart: grid, axis and reference level show with the panel; the line then draws
    // point by point, each point landing when its line of the script is said.
    const cw = W - 80, chH = pH - 150;
    const ch = labelledChart(ctx.th, { points: d.chart.points, axis: d.chart.axis, w: cw, h: chH, id: `${ctx.id}-ch` });
    body += `
    <div class="panel ${ctx.o}" id="${ctx.id}-panel" style="left:${L}px;top:${pTop}px;width:${W}px;height:${pH}px">
      <div class="f-mono ch-cap">${esc(d.chart.caption ?? "")}</div>
      <div id="${ctx.id}-chart" style="position:absolute;left:40px;top:100px;width:${cw}px;height:${chH}px">${ch.svg}</div>
    </div>`;
    script += `
      tl.fromTo("#${ctx.id}-panel", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, 0.08);
      tl.set("#${ctx.id}-chart .ch-line", { strokeDashoffset: ${ch.length} }, 0);
      tl.set(["#${ctx.id}-chart .ch-area", "#${ctx.id}-ch-link"], { opacity: 0 }, 0);
      tl.set("#${ctx.id}-chart .ch-pt", { opacity: 0 }, 0);
      ${ch.ref >= 0 ? `tl.fromTo("#${ctx.id}-ch-p${ch.ref}", { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0.2);` : ""}`;
    let prev = 0.2;
    ch.solid.forEach((i, k) => {
      const t = Math.max(prev + 0.15, ctx.at(d.chart.points[i], 0.4 + k * 0.6));
      if (k === 0) script += `
      ${ch.ref >= 0 ? `tl.to("#${ctx.id}-ch-link", { opacity: 1, duration: 0.3 }, ${r3(t - 0.1)});` : ""}`;
      else {
        const dur = Math.min(0.6, t - prev);
        script += `
      tl.to("#${ctx.id}-chart .ch-line", { strokeDashoffset: ${ch.length - ch.cum[k]}, duration: ${r3(dur)}, ease: "power2.inOut" }, ${r3(t - dur)});`;
      }
      script += `
      tl.fromTo("#${ctx.id}-ch-p${i}", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: "back.out(2)" }, ${r3(t)});`;
      prev = t;
    });
    script += `
      tl.to("#${ctx.id}-chart .ch-area", { opacity: 1, duration: 0.6, ease: "power2.out" }, ${r3(prev)});`;
  } else if (d.dots) {
    // A grid of dots, d.dots.on of them lit: a share of a whole (e.g. 80%).
    const dt = d.dots, cols = dt.cols ?? 10, count = dt.count ?? 100, rows = Math.ceil(count / cols);
    const cell = Math.min((W - 120) / cols, (pH - 130) / rows);
    const gw = cols * cell, gh = rows * cell, gx = (W - gw) / 2, gy = (pH - 60 - gh) / 2;
    let g = "";
    for (let i = 0; i < count; i++) g += `<i class="${i < (dt.on ?? 0) ? "on" : ""}" style="left:${(i % cols) * cell + cell * 0.14}px;top:${Math.floor(i / cols) * cell + cell * 0.14}px;width:${cell * 0.72}px;height:${cell * 0.72}px"></i>`;
    body += `
    <div class="panel ${ctx.o}" id="${ctx.id}-panel" style="left:${L}px;top:${pTop}px;width:${W}px;height:${pH}px">
      <div class="dots-grid" id="${ctx.id}-grid" style="left:${gx}px;top:${gy}px;width:${gw}px;height:${gh}px">${g}</div>
      <div class="f-mono dots-label" id="${ctx.id}-dl" style="left:40px;right:40px;bottom:30px;text-align:center">${esc(dt.label ?? "")}</div>
    </div>`;
    const at = ctx.at(dt, 0.3);
    script += `
      tl.fromTo("#${ctx.id}-panel", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, 0.08);
      tl.fromTo("#${ctx.id}-grid i.on", { backgroundColor: "rgba(255,255,255,0.12)", scale: 0.6 }, { backgroundColor: "${ctx.th.accent}", scale: 1, duration: 0.3, ease: "back.out(2)", stagger: ${r3(Math.min(0.012, 1.0 / count))} }, ${r3(at)});
      tl.fromTo("#${ctx.id}-dl", { opacity: 0 }, { opacity: 1, duration: 0.4 }, ${r3(at + 0.3)});`;
  } else if (d.chart) {
    const ch = chart(ctx.th, { points: d.chart.points, w: W - 80, h: pH - 160 });
    body += `
    <div class="panel ${ctx.o}" id="${ctx.id}-panel" style="left:${L}px;top:${pTop}px;width:${W}px;height:${pH}px">
      <div class="f-mono ch-cap">${esc(d.chart.caption ?? "")}</div>
      <div id="${ctx.id}-chart" style="position:absolute;left:40px;top:90px;width:${W - 80}px;height:${pH - 160}px">${ch.svg}</div>
      ${d.chart.from ? `<div class="f-mono ch-from">${esc(d.chart.from)}</div>` : ""}${d.chart.to ? `<div class="f-head ch-to">${hl(d.chart.to)}</div>` : ""}
    </div>`;
    script += `
      tl.fromTo("#${ctx.id}-panel", { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" }, 0.1);
      tl.fromTo("#${ctx.id}-chart .ch-line", { strokeDashoffset: ${ch.length} }, { strokeDashoffset: 0, duration: 1.0, ease: "power2.inOut" }, 0.2);
      tl.fromTo("#${ctx.id}-chart .ch-area", { opacity: 0 }, { opacity: 1, duration: 0.8, ease: "power2.out" }, 0.8);
      tl.fromTo("#${ctx.id}-chart .ch-dot", { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.4, ease: "back.out(2)" }, 1.15);`;
  } else {
    const inner = d.image
      ? `<img src="${ctx.media(d.image.src ?? d.image)}" alt="" style="width:100%;height:100%;object-fit:contain">`
      : art(d.art ?? "chart", ctx.th);
    const aw = Math.min(W - 120, (pH - 60) * (400 / 360));
    body += `
    <div class="panel ${ctx.o}" id="${ctx.id}-panel" style="left:${L}px;top:${pTop}px;width:${W}px;height:${pH}px">
      <div class="starfill" style="opacity:0.5"></div>
      <div id="${ctx.id}-art" style="position:absolute;left:${(W - aw) / 2}px;top:${(pH - aw * 0.9) / 2}px;width:${aw}px;height:${aw * 0.9}px">${inner}</div>
    </div>`;
    script += `
      tl.fromTo("#${ctx.id}-panel", { clipPath: "inset(100% 0% 0% 0% round 30px)" }, { clipPath: "inset(0% 0% 0% 0% round 30px)", duration: 0.6, ease: "expo.out" }, 0.08);
      tl.fromTo("#${ctx.id}-art", { scale: 0.7, y: 40 }, { scale: 1, y: 0, duration: 0.8, ease: "back.out(1.4)" }, 0.15);
      tl.fromTo("#${ctx.id}-art .art-steam path", { y: 10, opacity: 0 }, { y: -6, opacity: 0.8, duration: 1.0, ease: "power2.out", stagger: 0.2 }, 0.9);`;
  }
  return { body, script };
}

// ---------- quote: attributed words, with an optional dot grid for a big count ----------
// { eyebrow, quote, who, role, badge | image, dots?: {count, cols, label, line?} }
function quote(ctx) {
  const d = ctx.d;
  if (d.image) return quotePortrait(ctx);
  const rowTop = TOP + 54,
    badgeW = 270,
    badgeH = 180;
  const dots = d.dots;
  const cols = dots?.cols ?? 24;
  const cell = W / cols,
    rows = dots ? Math.ceil(dots.count / cols) : 0;
  const gridH = rows * cell;
  const gridTop = dots ? BOTTOM - 40 - gridH : BOTTOM;
  const markTop = rowTop + badgeH + 36;
  const qTop = markTop + 118;
  const qFit = fitBlock(d.quote, W, 5, 80, 40, { weight: 800 });
  let body = eyebrow(ctx, d.eyebrow, TOP);
  const whoFit = fitBlock(d.who ?? "", W - badgeW - 40, 2, 64, 36, { caps: true });
  body += `
    ${d.badge ? flagBadge(ctx, "flag", d.badge, { x: L, y: rowTop, w: badgeW, h: badgeH }) : ""}
    ${headLines(ctx, "who", whoFit.lines, whoFit.size, { x: L + badgeW + 40, y: rowTop + 14, width: W - badgeW - 40 })}
    <div class="f-mono quote-role ${ctx.o}" id="${ctx.id}-role" style="left:${L + badgeW + 40}px;top:${rowTop + 24 + whoFit.lines.length * whoFit.size}px;width:${W - badgeW - 40}px">${esc(d.role ?? "")}</div>
    <div class="quote-mark ${ctx.o}" id="${ctx.id}-qm" data-layout-ignore style="left:${L - 6}px;top:${markTop}px"><svg viewBox="0 0 120 90" width="150" height="112"><path d="M8 88 V52 C8 22 22 6 48 2 L52 16 C36 22 30 32 30 46 H50 V88 Z M68 88 V52 C68 22 82 6 108 2 L112 16 C96 22 90 32 90 46 H110 V88 Z" fill="var(--accent)"/></svg></div>
    <div class="quote-text ${ctx.o}" id="${ctx.id}-q" style="left:${L}px;top:${qTop}px;width:${W}px;font-size:${qFit.size}px">${qFit.lines.map((l, i) => `<div class="mask"><span id="${ctx.id}-q-${i}">${hl(l)}</span></div>`).join("")}</div>
  `;
  let script = eyebrowIn(ctx, 0.05);
  script += `
      ${d.badge ? `tl.fromTo("#${ctx.id}-flag", { opacity: 0, x: -60, rotation: -6 }, { opacity: 1, x: 0, rotation: -3, duration: 0.7, ease: "expo.out" }, 0.05);` : ""}
      ${riseLines(ctx, "who", whoFit.lines.length, 0.15)}
      tl.fromTo("#${ctx.id}-role", { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, 0.4);
      tl.fromTo("#${ctx.id}-qm", { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(1.8)" }, 0.3);
      tl.fromTo(${js(qFit.lines.map((_, i) => `#${ctx.id}-q-${i}`))}, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.55, ease: "expo.out", stagger: 0.1 }, 0.45);
  `;
  if (dots) {
    let g = "";
    for (let i = 0; i < dots.count; i++) g += `<i style="left:${(i % cols) * cell + cell * 0.18}px;top:${Math.floor(i / cols) * cell + cell * 0.18}px;width:${cell * 0.64}px;height:${cell * 0.64}px"></i>`;
    body += `
    <div class="dots-grid ${ctx.o}" id="${ctx.id}-grid" style="left:${L}px;top:${gridTop}px;width:${W}px;height:${gridH}px">${g}</div>
    <div class="dots-grid on ${ctx.o}" id="${ctx.id}-grid-on" style="left:${L}px;top:${gridTop}px;width:${W}px;height:${gridH}px">${g}</div>
    <div class="f-mono dots-label ${ctx.o}" id="${ctx.id}-dl" style="left:${L}px;top:${gridTop + gridH + 8}px;width:${W}px">${esc(dots.label ?? "")}</div>`;
    const at = ctx.at(dots, 0.9);
    script += `
      tl.fromTo("#${ctx.id}-grid", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power2.out" }, 0.5);
      tl.fromTo("#${ctx.id}-grid-on i", { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(2)", stagger: { each: ${r3(Math.min(0.006, 1.4 / dots.count))}, grid: [${rows}, ${cols}], from: "start" } }, ${r3(at)});
      tl.fromTo("#${ctx.id}-dl", { opacity: 0 }, { opacity: 1, duration: 0.4 }, ${r3(at + 0.4)});`;
  }
  return { body, script };
}

// Quote with a photo of the speaker: a tall portrait card on the left; name, role and the quote on
// the right; optional fact rows across the foot (for what others reported about it).
// { eyebrow, source, image, who, role, quote, facts?: [{k, v, icon?, line?}] }
function quotePortrait(ctx) {
  const d = ctx.d;
  const facts = d.facts ?? [];
  const rowH = 112;
  const rowTop = TOP + 58;
  const factsTop = BOTTOM - facts.length * rowH + 14;
  const PW = 460,
    PH = (facts.length ? factsTop - 30 : BOTTOM) - rowTop;
  const RX = L + PW + 40,
    RW = 1080 - L - RX;
  const whoFit = fitBlock(d.who ?? "", RW, 2, 80, 40, { caps: true });
  const wlh = Math.round(whoFit.size * 0.98);
  const roleTop = rowTop + 8 + whoFit.lines.length * wlh + 18;
  // Fewest lines first: a short quote stays on two lines rather than breaking word by word.
  let qFit = fitBlock(d.quote, RW, 2, 84, 60, { weight: 800 });
  if (qFit.lines.length > 2) qFit = fitBlock(d.quote, RW, 4, 84, 40, { weight: 800 });
  const qlh = Math.round(qFit.size * 1.14);
  const qTop = rowTop + PH - qFit.lines.length * qlh - 6;
  const markTop = qTop - 104;
  let body = eyebrow(ctx, d.eyebrow, TOP, d.source);
  body += `
    ${imageCard(ctx, "img", { tagAt: "bl", ...d.image, focus: d.image.focus ?? "50% 25%" }, { x: L, y: rowTop, w: PW, h: PH })}
    ${headLines(ctx, "who", whoFit.lines, whoFit.size, { x: RX, y: rowTop + 8, width: RW })}
    <div class="f-mono quote-role ${ctx.o}" id="${ctx.id}-role" style="left:${RX}px;top:${roleTop}px;width:${RW}px">${esc(d.role ?? "")}</div>
    <div class="${ctx.o} hl-bar" id="${ctx.id}-bar" style="left:${RX}px;top:${roleTop + 80}px;width:120px"></div>
    <div class="quote-mark ${ctx.o}" id="${ctx.id}-qm" data-layout-ignore style="left:${RX - 4}px;top:${markTop}px;width:112px;height:84px"><svg viewBox="0 0 120 90" width="112" height="84"><path d="M8 88 V52 C8 22 22 6 48 2 L52 16 C36 22 30 32 30 46 H50 V88 Z M68 88 V52 C68 22 82 6 108 2 L112 16 C96 22 90 32 90 46 H110 V88 Z" fill="var(--accent)"/></svg></div>
    <div class="quote-text ${ctx.o}" id="${ctx.id}-q" style="left:${RX}px;top:${qTop}px;width:${RW}px;font-size:${qFit.size}px">${qFit.lines.map((l, i) => `<div class="mask"><span id="${ctx.id}-q-${i}">${hl(l)}</span></div>`).join("")}</div>
    ${factRows(ctx, facts, { x: L, y: factsTop, w: W, rowH })}
  `;
  const script = `
      ${eyebrowIn(ctx, 0.05)}
      tl.fromTo("#${ctx.id}-img", { clipPath: "inset(0% 0% 100% 0% round 30px)" }, { clipPath: "inset(0% 0% 0% 0% round 30px)", duration: 0.8, ease: "expo.out" }, 0);
      ${pushIn(ctx, "img", 1.1, 1.0)}
      ${riseLines(ctx, "who", whoFit.lines.length, 0.2)}
      tl.fromTo("#${ctx.id}-role", { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, 0.45);
      tl.fromTo("#${ctx.id}-bar", { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.5, ease: "expo.out" }, 0.5);
      tl.fromTo("#${ctx.id}-qm", { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(1.8)" }, 0.45);
      tl.fromTo(${js(qFit.lines.map((_, i) => `#${ctx.id}-q-${i}`))}, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.55, ease: "expo.out", stagger: 0.1 }, 0.6);
      ${factsIn(ctx, facts, 1.2)}
  `;
  return { body, script };
}

// ---------- closing: where things stand, the question, the credits ----------
// { image, facts: [{k, v}], question, credits }
function closing(ctx) {
  const d = ctx.d;
  // Credits sit on the bottom edge and wrap in the browser; the height is estimated generously.
  const credLines = wrap(d.credits ?? "", 20, W - 60, { weight: 400 });
  const credH = credLines.length * 27;
  const credTop = BOTTOM - credH;
  const qFit = fitBlock(d.question ?? "", W, 3, 104, 56, { caps: true });
  const qlh = Math.round(qFit.size * 0.98);
  const qTop = credTop - 36 - qFit.lines.length * qlh;
  const facts = d.facts ?? [];
  const fH = 116,
    fTop = qTop - 44 - fH;
  const imgTop = TOP + 10,
    imgH = fTop - 30 - imgTop;
  const fw = (W - 16 * (facts.length - 1)) / Math.max(1, facts.length);
  let body = `
    ${d.image ? imageCard(ctx, "img", { tagAt: "tr", ...d.image }, { x: L, y: imgTop, w: W, h: imgH }) : ""}
    ${d.orbit === false ? "" : `<div class="${ctx.o}" id="${ctx.id}-orbit" data-layout-ignore style="position:absolute;left:${L}px;top:${imgTop}px;width:${W}px;height:${imgH}px;pointer-events:none">
      <svg viewBox="0 0 ${W} ${imgH}" width="${W}" height="${imgH}"><ellipse cx="${W / 2}" cy="${imgH * 0.55}" rx="${W * 0.46}" ry="${imgH * 0.22}" fill="none" stroke="var(--accent)" stroke-width="4" stroke-dasharray="3 12" stroke-linecap="round" transform="rotate(-12 ${W / 2} ${imgH * 0.55})"/></svg>
      <div id="${ctx.id}-sat" class="sat"></div>
    </div>`}
    ${facts
      .map(
        (f, i) =>
          `<div class="chip ${ctx.o}" id="${ctx.id}-f${i}" style="left:${L + i * (fw + 16)}px;top:${fTop}px;width:${fw}px;height:${fH}px"><div class="f-mono k">${esc(f.k)}</div><div class="v">${hl(f.v)}</div></div>`,
      )
      .join("\n    ")}
    <div class="${ctx.o}" id="${ctx.id}-qic" style="position:absolute;left:${1080 - L - 92}px;top:${qTop - 4}px;width:92px;height:92px;color:var(--accent)">${icon("bubble", 7)}</div>
    ${headLines(ctx, "q", qFit.lines, qFit.size, { y: qTop, width: W })}
    <div class="credits ${ctx.o}" id="${ctx.id}-cred" style="left:${L}px;bottom:${1920 - BOTTOM}px;width:${W}px">${esc(d.credits ?? "")}</div>
  `;
  const tQ = ctx.at(d.questionAt ?? { line: ctx.lines.length - 1 }, 1.0);
  // The satellite dot travels the orbit drawn over the photo.
  const cx = W / 2,
    cy = imgH * 0.55,
    rx = W * 0.46,
    ry = imgH * 0.22,
    rot = (-12 * Math.PI) / 180;
  let script = `
      ${d.image ? `tl.fromTo("#${ctx.id}-img", { clipPath: "inset(0% 0% 100% 0% round 30px)" }, { clipPath: "inset(0% 0% 0% 0% round 30px)", duration: 0.8, ease: "expo.out" }, 0);` : ""}
      ${d.image ? pushIn(ctx, "img", 1.0, 1.12) : ""}
      ${d.orbit === false ? "" : `tl.fromTo("#${ctx.id}-orbit", { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0.5);
      (function () {
        const el = document.getElementById("${ctx.id}-sat"), o = { a: 0 };
        const place = () => { const x = ${rx} * Math.cos(o.a), y = ${ry} * Math.sin(o.a);
          el.style.transform = "translate(" + (${cx} + x * ${Math.cos(rot).toFixed(4)} - y * ${Math.sin(rot).toFixed(4)} - 14) + "px," + (${cy} + x * ${Math.sin(rot).toFixed(4)} + y * ${Math.cos(rot).toFixed(4)} - 14) + "px)"; };
        tl.fromTo(o, { a: 0.6 }, { a: ${r3(0.6 + Math.PI * 1.6)}, duration: ${r3(ctx.dur)}, ease: "none", onUpdate: place }, 0);
      })();`}
      ${facts.map((f, i) => `tl.fromTo("#${ctx.id}-f${i}", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" }, ${r3(ctx.at(f, 0.3 + i * 0.15))});`).join("\n      ")}
      tl.fromTo("#${ctx.id}-qic", { scale: 0, rotation: -25 }, { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(1.8)" }, ${r3(tQ + 0.2)});
      ${riseLines(ctx, "q", qFit.lines.length, tQ - 0.05)}
      tl.fromTo("#${ctx.id}-cred", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power2.out" }, ${r3(tQ + 0.4)});
  `;
  return { body, script };
}

export const SCENES = { headline, profile, photo, timeline, stat, quote, closing };

// Styles every scene type shares (placed once in index.html).
export const SCENE_CSS = `
      .f-head { font-family: "Inter", sans-serif; font-weight: 900; letter-spacing: -0.025em; line-height: 0.98; text-transform: uppercase; color: var(--ink); }
      .f-mono { font-family: "JetBrains Mono", monospace; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; }
      .hl { color: var(--accent); }
      .mask { overflow: hidden; display: block; padding-bottom: 0.04em; margin-bottom: -0.04em; }
      .mask > span { display: inline-block; }
      .eyebrow { position: absolute; left: ${L}px; width: ${W}px; height: 34px; display: flex; align-items: center; gap: 16px; font-size: 24px; color: var(--accent); }
      .eyebrow i { display: block; width: 40px; height: 6px; background: var(--accent); flex: none; }
      .eyebrow .eb-right { margin-left: auto; font-style: normal; color: var(--muted); font-size: 20px; }
      .hl-bar { position: absolute; height: 10px; background: var(--accent); }
      .card { position: absolute; overflow: hidden; background: var(--panel); box-shadow: 0 30px 70px rgba(0,0,0,0.5); }
      .card .push { position: absolute; inset: 0; }
      .card img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      .card .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(var(--bg-rgb),0.25) 0%, rgba(var(--bg-rgb),0) 22%, rgba(var(--bg-rgb),0) 60%, rgba(var(--bg-rgb),0.7) 100%); }
      .tag { position: absolute; display: flex; gap: 12px; align-items: center; padding: 10px 16px 9px; border-radius: 10px; background: rgba(var(--bg-rgb),0.8); color: var(--ink); font-size: 19px; letter-spacing: 0.06em; white-space: nowrap; }
      .tag b { color: var(--warm); font-weight: 700; }
      .tag.vtag { transform-origin: 0 0; }
      .flagbadge { position: absolute; border-radius: 14px; overflow: hidden; box-shadow: 0 18px 40px rgba(0,0,0,0.5), 0 0 0 5px rgba(255,255,255,0.9); }
      .flagbadge img { display: block; width: 100%; height: 100%; object-fit: cover; }
      .flagbadge.logo { background: rgba(var(--bg-rgb),0.9); padding: 20px 26px; box-shadow: 0 18px 40px rgba(0,0,0,0.5), inset 0 0 0 2px rgba(255,255,255,0.18); }
      .flagbadge.logo img { object-fit: contain; }
      .chip { position: absolute; border-radius: 16px; background: var(--chip); border-left: 6px solid var(--accent); padding: 14px 22px; display: flex; flex-direction: column; justify-content: center; gap: 6px; }
      .chip .k, .fact .k { font-size: 19px; color: var(--muted); }
      .chip .v { font-family: "Inter", sans-serif; font-weight: 700; font-size: 38px; color: var(--ink); line-height: 1.1; white-space: nowrap; }
      .fact { position: absolute; display: flex; align-items: center; gap: 22px; border-bottom: 2px solid rgba(255,255,255,0.1); }
      .fact-ic { flex: none; width: 72px; height: 72px; border-radius: 14px; background: rgba(255,255,255,0.07); color: var(--accent); display: flex; align-items: center; justify-content: center; padding: 12px; }
      .fact-ic svg { width: 100%; height: 100%; }
      .fact-ic.flag { padding: 0; height: 48px; border-radius: 6px; overflow: hidden; }
      .fact-ic.flag img { width: 100%; height: 100%; object-fit: cover; }
      .fact-ic.dot::after { content: ""; width: 18px; height: 18px; border-radius: 50%; background: var(--accent); }
      .fact .v { font-family: "Inter", sans-serif; font-weight: 700; font-size: 40px; color: var(--ink); line-height: 1.1; margin-top: 4px; }
      .ncard { position: absolute; border-radius: 28px; background: linear-gradient(180deg, var(--chip), var(--panel)); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.06); padding: 26px 28px; }
      .ncard-art { position: relative; width: 100%; height: 300px; }
      .ncard-art svg { width: 100%; height: 100%; }
      .ncard-t { font-family: "Inter", sans-serif; font-weight: 900; font-size: 44px; color: var(--ink); margin-top: 20px; letter-spacing: -0.01em; }
      .ncard-x { font-family: "Inter", sans-serif; font-weight: 400; color: var(--muted); line-height: 1.3; margin-top: 10px; }
      .tl-card { position: absolute; border-radius: 24px; background: rgba(var(--panel-rgb),0.94); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.07); padding: 0 40px; display: flex; flex-direction: column; justify-content: center; gap: 8px; }
      .tl-glow { position: absolute; inset: 0; border-radius: 24px; background: linear-gradient(120deg, var(--accent-deep), rgba(var(--panel-rgb),0.6)); box-shadow: inset 0 0 0 3px var(--accent); }
      .tl-card > * { position: relative; }
      .tl-card > .tl-glow, .tl-card > .tl-icon { position: absolute; }
      .tl-time { color: var(--accent); line-height: 1; }
      .tl-title { font-family: "Inter", sans-serif; font-weight: 700; color: var(--ink); line-height: 1.12; max-width: 560px; }
      .tl-sub { font-size: 20px; color: var(--muted); }
      .tl-icon { position: absolute; right: 40px; top: 50%; margin-top: -75px; width: 150px; height: 150px; color: var(--accent); opacity: 0.9; }
      .tl-icon svg { width: 100%; height: 100%; }
      .tl-node { position: absolute; width: 44px; height: 44px; border-radius: 50%; border: 6px solid var(--accent); background: var(--bg); display: flex; align-items: center; justify-content: center; }
      .tl-node i { display: block; width: 16px; height: 16px; border-radius: 50%; background: var(--accent); }
      .duo { position: absolute; inset: 0; background: var(--bg); overflow: hidden; -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 66%, transparent 80%); mask-image: linear-gradient(180deg, #000 0%, #000 66%, transparent 80%); }
      .duo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; mix-blend-mode: luminosity; }
      .duo-fade { position: absolute; inset: 0; background: linear-gradient(180deg, var(--bg) 0%, rgba(var(--bg-rgb),0.2) 30%, rgba(var(--bg-rgb),0.4) 70%, var(--bg) 100%); }
      .duo.treated { -webkit-mask-image: none; mask-image: none; background: transparent; }
      .duo.treated img { mix-blend-mode: normal; }
      .duo.treated::after { display: none; }
      .duo.treated .duo-fade { background: linear-gradient(180deg, var(--bg) 0%, rgba(var(--bg-rgb),0.25) 28%, rgba(var(--bg-rgb),0.45) 62%, var(--bg) 80%); }
      .duo::after { content: ""; position: absolute; inset: 0; background: var(--accent-deep); mix-blend-mode: color; opacity: 0.8; }
      .panel { position: absolute; border-radius: 30px; overflow: hidden; background: radial-gradient(ellipse at 50% 30%, var(--accent-deep) 0%, var(--panel) 70%); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.06); }
      .panel svg { width: 100%; height: 100%; }
      .starfill { position: absolute; inset: 0; background-image: radial-gradient(circle, rgba(255,255,255,0.55) 1.5px, transparent 2px), radial-gradient(circle, rgba(255,255,255,0.3) 1px, transparent 1.5px); background-size: 90px 90px, 47px 47px; background-position: 13px 21px, 0 0; }
      .sub-copy { position: absolute; font-family: "Inter", sans-serif; font-weight: 400; color: var(--muted); line-height: 1.25; }
      .ch-cap { position: absolute; left: 40px; top: 34px; font-size: 22px; color: var(--muted); }
      .ch-from { position: absolute; left: 40px; bottom: 26px; font-size: 24px; color: var(--muted); }
      .ch-to { position: absolute; right: 40px; bottom: 18px; font-size: 64px; color: var(--accent); }
      .quote-mark { position: absolute; width: 150px; height: 112px; }
      .quote-text { position: absolute; font-family: "Inter", sans-serif; font-weight: 700; color: var(--ink); line-height: 1.14; letter-spacing: -0.015em; }
      .quote-role { position: absolute; font-size: 20px; color: var(--muted); line-height: 1.4; }
      .dots-grid { position: absolute; }
      .dots-grid i { position: absolute; display: block; border-radius: 50%; background: rgba(255,255,255,0.12); }
      .dots-grid.on i { background: var(--accent); }
      .dots-label { position: absolute; font-size: 20px; color: var(--muted); text-align: right; }
      .credits { position: absolute; font-family: "Inter", sans-serif; font-weight: 400; font-size: 20px; line-height: 27px; color: var(--muted); }
      .sat { position: absolute; left: 0; top: 0; width: 28px; height: 28px; border-radius: 50%; background: var(--warm); box-shadow: 0 0 0 8px rgba(244,193,82,0.25), 0 0 30px rgba(244,193,82,0.8); }
`;
