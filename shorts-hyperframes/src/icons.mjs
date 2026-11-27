// Round icons, drawn as SVG strokes so no font or emoji glyph is needed.
// Each entry is the inner markup of a 100x100 viewBox; stroke colour comes from `currentColor`.
export const ICONS = {
  book: `
    <path d="M50 26 C40 19 24 18 12 21 V79 C24 76 40 77 50 84 C60 77 76 76 88 79 V21 C76 18 60 19 50 26 Z"/>
    <path d="M50 26 V84"/>
    <path d="M21 34 C29 33 37 34 42 37 M21 46 C29 45 37 46 42 49 M58 37 C63 34 71 33 79 34 M58 49 C63 46 71 45 79 46"/>`,
  mountain: `
    <path d="M6 82 L36 30 L52 56 L64 40 L94 82 Z"/>
    <path d="M28 44 L36 30 L44 44 L39 41 L33 46 Z" fill="currentColor"/>
    <circle cx="74" cy="20" r="8"/>`,
  swords: `
    <path d="M18 14 L70 66 M14 18 L66 70 M14 14 L18 14 L14 18 Z"/>
    <path d="M60 76 L76 60 M70 70 L84 84"/>
    <path d="M82 14 L30 66 M86 18 L34 70 M86 14 L82 14 L86 18 Z"/>
    <path d="M40 76 L24 60 M30 70 L16 84"/>`,
  scroll: `
    <path d="M24 18 H74 C80 18 84 22 84 28 V30 H34"/>
    <path d="M24 18 C18 18 14 22 14 28 C14 34 18 38 24 38 H34 V78 C34 84 38 88 44 88 H80 C86 88 90 84 90 78 V74 H44"/>
    <path d="M34 38 V28 C34 22 30 18 24 18"/>
    <path d="M46 48 H74 M46 60 H70"/>`,
  sound: `
    <path d="M14 40 H30 L50 22 V78 L30 60 H14 Z"/>
    <path d="M62 36 C68 42 68 58 62 64 M72 26 C84 38 84 62 72 74"/>`,
  bolt: `
    <path d="M58 8 L22 56 H48 L40 92 L80 40 H54 Z"/>`,
  disc: `
    <circle cx="50" cy="50" r="40"/>
    <circle cx="50" cy="50" r="12"/>
    <path d="M50 22 C38 22 28 30 24 40 M50 78 C62 78 72 70 76 60"/>`,
  heart: `
    <path d="M50 84 C20 64 10 48 10 34 C10 22 20 14 31 14 C40 14 46 20 50 27 C54 20 60 14 69 14 C80 14 90 22 90 34 C90 48 80 64 50 84 Z"/>`,
  coin: `
    <ellipse cx="50" cy="50" rx="38" ry="38"/>
    <path d="M60 34 C56 30 44 29 41 36 C38 44 62 46 60 58 C58 68 44 68 38 63 M50 24 V30 M50 70 V76"/>`,
  star: `
    <path d="M50 10 L61 38 L91 39 L67 58 L76 88 L50 70 L24 88 L33 58 L9 39 L39 38 Z"/>`,
  bubble: `
    <path d="M14 22 C14 17 18 14 23 14 H77 C82 14 86 17 86 22 V60 C86 65 82 68 77 68 H44 L26 84 V68 H23 C18 68 14 65 14 60 Z"/>`,
};

export function icon(name, { stroke = 7, extra = "" } = {}) {
  const body = ICONS[name] ?? ICONS.star;
  return `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;
}
