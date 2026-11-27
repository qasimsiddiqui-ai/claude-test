// Shape of a content file (content/*.json). Everything that defines one video
// lives in that file; the code below only knows how to draw these scene types.

export type SideKey = "a" | "b";
export type FontKey = "display" | "slab" | "serif" | "sans" | "mono";
export type MotifKey = "sunMesa" | "moonPines" | "waves" | "grid";
export type IconKey =
  | "book"
  | "compass"
  | "swords"
  | "scroll"
  | "crown"
  | "bolt"
  | "ruler"
  | "eye"
  | "star";

export type Side = {
  name: string; // full title, shown on the intro card
  short: string; // shown in big kinetic type
  tag: string; // 2-5 chars, shown on the scoreboard
  studio?: string;
  year?: number;
  font: FontKey;
  motif: MotifKey;
  colors: { primary: string; secondary: string; deep: string };
};

// A spoken line. Either plain text, or text plus an explicit visual cue name.
export type Line = string | { text: string; cue?: string };

type SceneBase = { lines: Line[]; holdSeconds?: number };

export type HookScene = SceneBase & { type: "hook"; kicker?: string };
export type IntroScene = SceneBase & { type: "intro" };
export type RoundScene = SceneBase & {
  type: "round";
  title: string;
  icon: IconKey;
  winner: SideKey;
  a: { detail: string };
  b: { detail: string };
};
export type VerdictScene = SceneBase & {
  type: "verdict";
  winner: SideKey;
  headline: string;
  tiebreaker?: { title: string; items: string[] };
};
export type CtaScene = SceneBase & { type: "cta"; prompt?: string };

export type Scene = HookScene | IntroScene | RoundScene | VerdictScene | CtaScene;

export type Content = {
  meta: {
    title: string;
    fps: number;
    width: number;
    height: number;
    wordsPerSecond: number;
    minLineSeconds: number;
    linePauseSeconds: number;
    endHoldSeconds: number;
    background: string;
    subtitleHighlight: string;
  };
  sides: { a: Side; b: Side };
  scenes: Scene[];
};

// ---------------------------------------------------------------------------
// News-explainer format ("format": "news"). One content file + its images in
// public/<folder>/ define a video. Image `src` paths are relative to public/.

// Script line markup: wrap ONE word or number in *asterisks* to colour it in the
// subtitle. A non-breaking space (U+00A0) keeps words on the same subtitle line.

export type NewsImage = {
  src: string;
  // Small on-screen label, e.g. "Archive: Shenzhou-13 launch, 2021". Required for
  // archive or generic images that could be mistaken for the event itself.
  label?: string;
  // Visual treatment: natural colour with a palette grade, duotone in the
  // palette, or a cut-out with transparent background (PNG/SVG, no crop).
  treatment?: "natural" | "duotone" | "cutout";
  // object-position for the crop, e.g. "50% 30%".
  focus?: string;
  // Slow push-in: zoom at the start and end of the scene (default 1.0 -> 1.08).
  zoom?: [number, number];
  // Blur in px, to keep a photo as texture when its detail must not be read
  // (e.g. old ticker numbers on a trading-floor wall).
  blur?: number;
};

// Drawn SVG illustrations available to scenes.
export type IllustrationKey = "astronaut" | "orbit" | "earth" | "stars" | "none";
// Drawn line icons for list items.
export type NewsIconKey =
  | "algae"
  | "seed"
  | "dish"
  | "rocket"
  | "orbit"
  | "helmet"
  | "calendar"
  | "clock"
  | "flag"
  | "chart"
  | "building"
  | "person"
  | "quote"
  | "comment";

export type NewsLine = string | { text: string; cue?: string };

type NewsSceneBase = {
  lines: NewsLine[];
  holdSeconds?: number;
  kicker?: string; // small label above the scene's main text
  background?: NewsImage; // full-bleed image behind the scene
  illustration?: IllustrationKey; // drawn backdrop/figure (scene decides where)
};

// Big headline over an image, with an optional drawn figure and flag.
export type NewsHeadlineScene = NewsSceneBase & {
  type: "headline";
  title: string; // use *word* to colour a word, "\n" to force a break
  flag?: string; // image path of a flag shown with the kicker (cropped 3:2)
  logo?: string; // image path of a logo shown with the kicker (whole, own aspect)
};

// A person or organisation: name in big type, a portrait/logo (or drawn
// figure when there is no photo), and short fact chips.
export type NewsProfileScene = NewsSceneBase & {
  type: "profile";
  name: string;
  role?: string;
  image?: NewsImage; // portrait or logo; omit to use `illustration`
  flag?: string;
  logo?: string; // shown whole beside the role
  facts?: { label: string; value: string }[];
  note?: string; // e.g. "Illustration: no photo available"
};

// A cropped photo card with caption, plus optional icon items under it.
export type NewsPhotoScene = NewsSceneBase & {
  type: "photo";
  title: string;
  image: NewsImage;
  source?: string; // e.g. "According to SUPARCO"
  items?: { icon: NewsIconKey; title: string; detail?: string }[];
};

// A big number or stat, optionally counted up, with people chips, tags or a
// small line chart (for prices).
export type NewsStatScene = NewsSceneBase & {
  type: "stat";
  value: string; // e.g. "1st", "100+", "$42.10", "+18%"
  countUp?: boolean; // animate the leading number up from 0
  label: string;
  icon?: NewsIconKey; // drawn icon beside the number
  source?: string;
  tone?: "accent" | "accent2"; // colour of the number and chart (e.g. accent2 for a fall)
  tags?: string[];
  people?: { name: string; role?: string; flag?: string; highlight?: boolean }[];
  peopleIcon?: NewsIconKey; // icon on each person chip (default "person")
  chart?: { points: number[]; labels?: [string, string]; caption?: string };
  // A share-of-whole grid: `lit` of `count` dots light up (e.g. 80 of 100).
  dots?: { count: number; lit: number; cols?: number; label?: string };
};

// A price chart with labelled points (e.g. a day's open, high, low, close)
// and an optional dashed reference line (e.g. the IPO price). Points are
// evenly spaced in order: spacing is not to time scale. A readout above the
// chart shows the latest point; values are revealed, never counted.
// Point i appears on the line with "cue": "item<i+1>", else 1 s after the
// previous point (the first on line 2, or mid line 1).
export type NewsChartScene = NewsSceneBase & {
  type: "chart";
  title: string; // *word* colours a word
  source?: string;
  logo?: string; // shown whole beside the title
  prefix?: string; // axis-label prefix, e.g. "$"
  reference?: { label: string; value: number; text: string; note?: string };
  points: { label: string; value: number; text: string; note?: string }[];
  caption?: string; // under the chart, e.g. "Spacing is not to time scale"
};

// Dated events along a vertical line, with an optional side image.
export type NewsTimelineScene = NewsSceneBase & {
  type: "timeline";
  title: string;
  subtitle?: string;
  image?: NewsImage; // shown beside the line (a cut-out works best)
  items: { when: string; title: string; detail?: string }[];
};

// A pull quote with attribution, and an optional dot-grid stat under it.
export type NewsQuoteScene = NewsSceneBase & {
  type: "quote";
  quote: string; // *word* colours a word
  who: string;
  whoRole?: string;
  flag?: string;
  logo?: string; // shown whole beside the speaker
  dots?: { count: number; label: string }; // e.g. 240 dots = 240 million
};

// Closing question and credits line.
export type NewsClosingScene = NewsSceneBase & {
  type: "closing";
  question: string;
  facts?: { label: string; value: string }[];
  credits: string;
};

export type NewsScene =
  | NewsHeadlineScene
  | NewsProfileScene
  | NewsPhotoScene
  | NewsStatScene
  | NewsChartScene
  | NewsTimelineScene
  | NewsQuoteScene
  | NewsClosingScene;

export type NewsContent = {
  format: "news";
  meta: Content["meta"] & {
    topicTag: string; // persistent tag at the top, e.g. "PAKISTAN IN SPACE"
    topicFlag?: string; // small flag shown with the tag (cropped 3:2)
    topicLogo?: string; // small logo shown with the tag (whole, own aspect)
    dateline?: string; // e.g. "NOV 2026"
    crf?: number; // render quality override (read by render.sh)
    theme: {
      bg: string; // darkest background
      deep: string; // panels and duotone shadows
      accent: string; // highlight colour (subtitle key word, numbers)
      accent2: string; // secondary highlight
      light: string; // duotone highlights, light text
      // Drawn backdrop behind scenes without a photo: "stars" (space) or
      // "circuit" (circuit-board traces and grid, for tech and business).
      backdrop?: "stars" | "circuit";
    };
  };
  scenes: NewsScene[];
};

export type AnyContent = Content | NewsContent;
export const isNews = (c: AnyContent): c is NewsContent => (c as NewsContent).format === "news";
