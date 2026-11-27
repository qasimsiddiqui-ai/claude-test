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
