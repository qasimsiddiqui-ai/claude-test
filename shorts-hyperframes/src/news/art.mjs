// Illustrations drawn in code for the news format. Each returns a complete <svg> string.
// Colours come from the theme passed in, so a new topic restyles them through its data file.
// Used where there is no photo (a person without a free photo, a process, a number).

// Deterministic pseudo-random numbers (HyperFrames renders must be the same every time).
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A suited astronaut, head and shoulders, visor closed: stands in for a person with no free photo.
// `patch` is optional inner SVG for the shoulder patch (drawn in a 60x40 box).
function astronaut(th, { patch = "" } = {}) {
  return `<svg viewBox="0 0 400 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="as-suit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F6F8"/><stop offset="1" stop-color="#C9D1DA"/></linearGradient>
    <linearGradient id="as-visor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${th.warm}"/><stop offset="0.55" stop-color="#B8791F"/><stop offset="1" stop-color="#3A2408"/></linearGradient>
    <radialGradient id="as-helm" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C5CDD6"/></radialGradient>
  </defs>
  <!-- torso -->
  <path d="M40 420 C40 330 90 292 150 280 L250 280 C310 292 360 330 360 420 Z" fill="url(#as-suit)"/>
  <path d="M150 280 C160 330 240 330 250 280" fill="none" stroke="#AEB8C4" stroke-width="6"/>
  <rect x="160" y="330" width="80" height="62" rx="10" fill="#DCE2E8" stroke="#AEB8C4" stroke-width="4"/>
  <circle cx="180" cy="350" r="6" fill="${th.accent}"/><circle cx="200" cy="350" r="6" fill="${th.warm}"/><circle cx="220" cy="350" r="6" fill="#E25A4A"/>
  <rect x="172" y="368" width="56" height="8" rx="4" fill="#AEB8C4"/>
  <g transform="translate(64 330) rotate(-8)"><rect width="64" height="44" rx="6" fill="#fff" stroke="#AEB8C4" stroke-width="3"/>${patch ? `<g transform="translate(2 2)">${patch}</g>` : ""}</g>
  <!-- neck ring -->
  <ellipse cx="200" cy="282" rx="86" ry="22" fill="#AEB8C4"/>
  <!-- helmet -->
  <circle cx="200" cy="170" r="124" fill="url(#as-helm)"/>
  <circle cx="200" cy="170" r="124" fill="none" stroke="#AEB8C4" stroke-width="6"/>
  <path d="M104 160 C104 96 150 70 200 70 C250 70 296 96 296 160 C296 222 256 250 200 250 C144 250 104 222 104 160 Z" fill="url(#as-visor)"/>
  <path d="M128 140 C138 104 168 88 204 86" fill="none" stroke="#FFF6DC" stroke-width="14" stroke-linecap="round" opacity="0.75"/>
  <path d="M250 214 C266 204 276 190 280 176" fill="none" stroke="#FFF6DC" stroke-width="7" stroke-linecap="round" opacity="0.45"/>
  <rect x="84" y="150" width="22" height="56" rx="8" fill="#C5CDD6"/><rect x="294" y="150" width="22" height="56" rx="8" fill="#C5CDD6"/>
</svg>`;
}

// The flag of Pakistan, simplified for a small patch (60x40 box).
export const PK_PATCH = `<rect width="60" height="40" fill="#fff"/><rect x="15" width="45" height="40" fill="#01411C"/>
  <circle cx="39" cy="20" r="11" fill="#fff"/><circle cx="42.5" cy="17.5" r="10" fill="#01411C"/>
  <path d="M46 12 l1.4 3.6 3.8 .2 -3 2.4 1 3.7 -3.2 -2.1 -3.2 2.1 1 -3.7 -3 -2.4 3.8 -.2 Z" fill="#fff"/>`;

// Microalgae: a cluster of green cells with oxygen bubbles rising.
function microalgae(th) {
  const r = rng(7);
  let cells = "";
  const spots = [
    [120, 200, 54], [200, 160, 44], [190, 250, 60], [280, 210, 48], [110, 300, 38], [270, 300, 42], [340, 270, 30], [60, 240, 26],
  ];
  for (const [x, y, s] of spots) {
    cells += `<circle cx="${x}" cy="${y}" r="${s}" fill="${th.accent}" fill-opacity="0.28" stroke="${th.accent}" stroke-width="5"/>`;
    cells += `<circle cx="${x + s * 0.2}" cy="${y - s * 0.15}" r="${s * 0.32}" fill="${th.accent}" fill-opacity="0.75"/>`;
    for (let i = 0; i < 3; i++) cells += `<circle cx="${x - s * 0.4 + r() * s * 0.5}" cy="${y + s * 0.2 + r() * s * 0.3}" r="${3 + r() * 4}" fill="#D9FBE8" opacity="0.8"/>`;
  }
  let bubbles = "";
  [[150, 92, 14], [232, 70, 10], [300, 112, 18], [92, 120, 9], [356, 160, 11]].forEach(([x, y, s], i) => {
    bubbles += `<g class="art-bubble" data-i="${i}"><circle cx="${x}" cy="${y}" r="${s}" fill="none" stroke="#BFE9FF" stroke-width="4"/><text x="${x}" y="${y + 5}" font-family="Inter" font-weight="700" font-size="${Math.max(9, s)}" fill="#BFE9FF" text-anchor="middle">${s > 12 ? 'O<tspan dy="3" font-size="70%">2</tspan>' : ""}</text></g>`;
  });
  return `<svg viewBox="0 0 400 360" xmlns="http://www.w3.org/2000/svg">${cells}${bubbles}</svg>`;
}

// Quinoa seeds with one sprouting.
function seeds(th) {
  const r = rng(11);
  let s = "";
  for (let i = 0; i < 26; i++) {
    const x = 70 + r() * 260,
      y = 250 + r() * 70,
      rot = r() * 180;
    s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="17" ry="13" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#E9D7A8" stroke="#B89A5A" stroke-width="3"/>`;
  }
  return `<svg viewBox="0 0 400 360" xmlns="http://www.w3.org/2000/svg">
  <path d="M40 330 C120 300 280 300 360 330" fill="none" stroke="#6E5A33" stroke-width="6" stroke-linecap="round" opacity="0.6"/>
  ${s}
  <g class="art-sprout">
    <path d="M200 262 C200 200 196 160 204 110" fill="none" stroke="${th.accent}" stroke-width="9" stroke-linecap="round"/>
    <path d="M204 150 C170 120 136 126 122 142 C150 162 182 162 204 150 Z" fill="${th.accent}"/>
    <path d="M206 124 C232 90 270 88 286 100 C266 128 232 134 206 124 Z" fill="${th.accent}"/>
    <ellipse cx="200" cy="268" rx="20" ry="15" fill="#E9D7A8" stroke="#B89A5A" stroke-width="3"/>
  </g>
  <g fill="none" stroke="${th.warm}" stroke-width="4" stroke-linecap="round" opacity="0.9">
    <path d="M60 80 l14 14 M74 80 l-14 14"/><path d="M330 60 l10 10 M340 60 l-10 10"/><circle cx="320" cy="170" r="6"/><circle cx="84" cy="180" r="4"/>
  </g>
</svg>`;
}

// A bowl of food with steam.
function bowl(th) {
  return `<svg viewBox="0 0 400 360" xmlns="http://www.w3.org/2000/svg">
  <g class="art-steam" fill="none" stroke="#DCE6F0" stroke-width="8" stroke-linecap="round" opacity="0.7">
    <path d="M150 140 C130 110 170 90 150 56"/><path d="M200 130 C180 96 220 78 200 40"/><path d="M250 140 C230 110 270 90 250 56"/>
  </g>
  <ellipse cx="200" cy="190" rx="160" ry="34" fill="#7A3B12"/>
  <ellipse cx="200" cy="186" rx="150" ry="26" fill="#A8541C"/>
  <circle cx="150" cy="184" r="16" fill="#5E2A0C"/><circle cx="210" cy="178" r="18" fill="#6B300E"/><circle cx="262" cy="186" r="14" fill="#5E2A0C"/>
  <path d="M120 182 l10 -6 M290 180 l8 -8 M180 192 l12 -2" stroke="${th.accent}" stroke-width="6" stroke-linecap="round"/>
  <path d="M40 190 C44 280 110 330 200 330 C290 330 356 280 360 190 Z" fill="#F1F4F7"/>
  <path d="M40 190 C44 280 110 330 200 330 C290 330 356 280 360 190" fill="none" stroke="#C5CDD6" stroke-width="6"/>
  <path d="M70 240 C120 262 280 262 330 240" fill="none" stroke="${th.accent}" stroke-width="10"/>
  <rect x="150" y="326" width="100" height="18" rx="9" fill="#C5CDD6"/>
</svg>`;
}

// Small line icons for timeline events (100x100, stroke = currentColor).
const ICONS = {
  rocket: `<path d="M50 8 C66 22 70 44 66 66 H34 C30 44 34 22 50 8 Z"/><circle cx="50" cy="38" r="8"/><path d="M34 56 L20 74 L34 70 M66 56 L80 74 L66 70"/><path d="M42 74 C42 84 50 92 50 92 C50 92 58 84 58 74"/>`,
  dock: `<rect x="8" y="38" width="30" height="24" rx="4"/><rect x="62" y="38" width="30" height="24" rx="4"/><path d="M38 50 H46 M54 50 H62"/><path d="M46 42 V58 M54 42 V58"/><path d="M14 30 L14 20 H32 V30 M68 30 V20 H86 V30" opacity="0.6"/>`,
  hatch: `<circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="24"/><path d="M50 26 V36 M50 64 V74 M26 50 H36 M64 50 H74"/><path d="M78 22 L90 10"/>`,
  station: `<rect x="40" y="42" width="20" height="16" rx="3"/><path d="M8 50 H40 M60 50 H92"/><rect x="10" y="20" width="16" height="24"/><rect x="10" y="56" width="16" height="24"/><rect x="74" y="20" width="16" height="24"/><rect x="74" y="56" width="16" height="24"/>`,
  clock: `<circle cx="50" cy="50" r="38"/><path d="M50 26 V50 L66 60"/>`,
  flask: `<path d="M38 12 H62 M42 12 V40 L20 84 H80 L58 40 V12"/><path d="M30 64 H70"/>`,
  chart: `<path d="M12 84 H88 M12 84 V14"/><path d="M20 70 L40 52 L56 60 L84 26"/><path d="M70 26 H84 V40"/>`,
  bell: `<path d="M30 70 V46 C30 32 38 24 50 24 C62 24 70 32 70 46 V70 Z M24 70 H76"/><path d="M44 80 C44 86 56 86 56 80"/>`,
  person: `<circle cx="50" cy="32" r="16"/><path d="M20 88 C20 62 34 54 50 54 C66 54 80 62 80 88"/>`,
  building: `<rect x="22" y="14" width="56" height="74"/><path d="M34 28 H44 M56 28 H66 M34 44 H44 M56 44 H66 M34 60 H44 M56 60 H66"/><path d="M44 88 V74 H56 V88"/>`,
  bubble: `<path d="M14 22 C14 17 18 14 23 14 H77 C82 14 86 17 86 22 V60 C86 65 82 68 77 68 H44 L26 84 V68 H23 C18 68 14 65 14 60 Z"/>`,
  pin: `<path d="M50 90 C50 90 20 58 20 38 C20 21 33 10 50 10 C67 10 80 21 80 38 C80 58 50 90 50 90 Z"/><circle cx="50" cy="38" r="11"/>`,
  calendar: `<rect x="14" y="20" width="72" height="66" rx="6"/><path d="M14 38 H86 M32 12 V28 M68 12 V28"/>`,
  search: `<circle cx="42" cy="42" r="26"/><path d="M61 61 L86 86"/>`,
  capitol: `<path d="M50 8 V16 M30 40 C30 26 40 18 50 18 C60 18 70 26 70 40 Z M24 40 H76 M28 46 V78 M42 46 V78 M58 46 V78 M72 46 V78 M14 86 H86 M18 78 H82"/>`,
  exit: `<path d="M44 14 H18 V86 H44"/><path d="M40 50 H86 M70 34 L86 50 L70 66"/>`,
  ticket: `<path d="M14 30 H86 V44 C80 44 76 47 76 50 C76 53 80 56 86 56 V70 H14 V56 C20 56 24 53 24 50 C24 47 20 44 14 44 Z"/><path d="M36 50 L46 60 L66 40"/>`,
};
export function icon(name, stroke = 6) {
  return `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${ICONS[name] ?? ICONS.clock}</svg>`;
}

// A line chart from data points (for share prices and other series). Returns { svg, length }.
export function chart(th, { points, w = 900, h = 420, pad = 24 }) {
  const vals = points.map((p) => (typeof p === "number" ? p : p.v));
  const min = Math.min(...vals),
    max = Math.max(...vals);
  const span = max - min || 1;
  const xy = vals.map((v, i) => [pad + (i * (w - 2 * pad)) / Math.max(1, vals.length - 1), pad + (1 - (v - min) / span) * (h - 2 * pad)]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  let len = 0;
  for (let i = 1; i < xy.length; i++) len += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
  const area = `${d} L${xy[xy.length - 1][0].toFixed(1)} ${h} L${xy[0][0].toFixed(1)} ${h} Z`;
  let grid = "";
  for (let i = 1; i < 4; i++) grid += `<path d="M0 ${(h * i) / 4} H${w}" stroke="${th.muted}" stroke-opacity="0.25" stroke-width="2" stroke-dasharray="6 10"/>`;
  const last = xy[xy.length - 1];
  return {
    length: Math.ceil(len),
    svg: `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" overflow="visible">
    <defs><linearGradient id="ch-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${th.accent}" stop-opacity="0.35"/><stop offset="1" stop-color="${th.accent}" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path class="ch-area" d="${area}" fill="url(#ch-fill)"/>
    <path class="ch-line" d="${d}" fill="none" stroke="${th.accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${Math.ceil(len)}" stroke-dashoffset="0"/>
    <circle class="ch-dot" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="14" fill="${th.accent}" stroke="${th.bg}" stroke-width="5"/>
  </svg>`,
  };
}

// A to-scale chart with a labelled value axis and labelled points (e.g. a day's share prices).
// points: [{ v, label, value, pos: "above"|"below", ref }]; a point with ref: true (e.g. an IPO price)
// is drawn as a dashed level line with its dot in the first slot. axis: { min, max, step, prefix }.
// Points are evenly spaced: the x axis is an order, not a time scale.
// A faint track of the whole line shows from the start, so the chart is never blank while it draws.
// Returns { svg, length, cum } where cum[k] is the line length up to the k-th non-ref point.
export function labelledChart(th, { points, axis, w = 860, h = 500, id = "ch" }) {
  const gx = 92, top = 24, bot = 24, x0 = gx + 70, x1 = w - 90;
  const { min, max, step = 10, prefix = "" } = axis;
  const Y = (v) => top + (1 - (v - min) / (max - min)) * (h - top - bot);
  const X = (i) => x0 + (i * (x1 - x0)) / Math.max(1, points.length - 1);
  let grid = "";
  for (let v = min; v <= max + 1e-9; v += step)
    grid += `<path d="M${gx} ${Y(v).toFixed(1)} H${w}" stroke="${th.muted}" stroke-opacity="0.22" stroke-width="2"/><text x="0" y="${(Y(v) + 8).toFixed(1)}" fill="${th.muted}" font-family="JetBrains Mono, monospace" font-weight="700" font-size="22">${prefix}${v}</text>`;
  const ref = points.findIndex((p) => p.ref);
  const solid = points.map((p, i) => ({ ...p, i })).filter((p) => !p.ref);
  const xy = solid.map((p) => [X(p.i), Y(p.v)]);
  const d = xy.map(([x, y], k) => `${k ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const cum = [0];
  for (let k = 1; k < xy.length; k++) cum.push(cum[k - 1] + Math.hypot(xy[k][0] - xy[k - 1][0], xy[k][1] - xy[k - 1][1]));
  const len = Math.ceil(cum[cum.length - 1]);
  const area = `${d} L${xy[xy.length - 1][0].toFixed(1)} ${h} L${xy[0][0].toFixed(1)} ${h} Z`;
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const pt = (p, i) => {
    const x = X(i), y = Y(p.v), up = (p.pos ?? "above") === "above";
    const col = p.ref ? th.muted : th.accent;
    return `<g class="ch-pt" id="${id}-p${i}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="${p.ref ? th.bg : col}" stroke="${p.ref ? col : th.bg}" stroke-width="5"/>
      <text x="${x.toFixed(1)}" y="${(up ? y - 72 : y + 88).toFixed(1)}" text-anchor="middle" fill="${th.muted}" font-family="JetBrains Mono, monospace" font-weight="700" font-size="21" letter-spacing="2" paint-order="stroke" stroke="${th.panel}" stroke-width="8" stroke-linejoin="round">${esc(p.label).toUpperCase()}</text>
      <text x="${x.toFixed(1)}" y="${(up ? y - 28 : y + 54).toFixed(1)}" text-anchor="middle" fill="${th.ink}" font-family="Inter, sans-serif" font-weight="800" font-size="40" paint-order="stroke" stroke="${th.panel}" stroke-width="8" stroke-linejoin="round">${esc(p.value ?? p.v)}</text></g>`;
  };
  const refLine =
    ref < 0
      ? ""
      : `<path class="ch-ref" d="M${gx} ${Y(points[ref].v).toFixed(1)} H${w}" stroke="${th.ink}" stroke-opacity="0.55" stroke-width="3" stroke-dasharray="10 10"/>
    <path class="ch-link" id="${id}-link" d="M${X(ref).toFixed(1)} ${Y(points[ref].v).toFixed(1)} L${xy[0][0].toFixed(1)} ${xy[0][1].toFixed(1)}" stroke="${th.accent}" stroke-opacity="0.8" stroke-width="5" stroke-dasharray="4 12" stroke-linecap="round" fill="none"/>`;
  return {
    length: len,
    cum: cum.map((c) => Math.round(c)),
    solid: solid.map((p) => p.i),
    ref,
    svg: `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" overflow="visible">
    <defs><linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${th.accent}" stop-opacity="0.32"/><stop offset="1" stop-color="${th.accent}" stop-opacity="0"/></linearGradient></defs>
    ${grid}${refLine}<path class="ch-area" d="${area}" fill="url(#${id}-fill)"/>
    <path class="ch-ghost" d="${d}" fill="none" stroke="${th.ink}" stroke-opacity="0.14" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path class="ch-line" d="${d}" fill="none" stroke="${th.accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${len}" stroke-dashoffset="0"/>
    ${points.map(pt).join("\n    ")}
  </svg>`,
  };
}

export function art(name, th) {
  switch (name) {
    case "astronaut":
      return astronaut(th, { patch: PK_PATCH });
    case "astronaut-plain":
      return astronaut(th);
    case "microalgae":
      return microalgae(th);
    case "seeds":
      return seeds(th);
    case "bowl":
      return bowl(th);
    default:
      if (ICONS[name]) return `<div style="color:${th.ink};width:100%;height:100%">${icon(name, 5)}</div>`;
      throw new Error(`unknown illustration "${name}" (known: astronaut, astronaut-plain, microalgae, seeds, bowl, ${Object.keys(ICONS).join(", ")})`);
  }
}
export const ART_NAMES = ["astronaut", "astronaut-plain", "microalgae", "seeds", "bowl", ...Object.keys(ICONS)];
