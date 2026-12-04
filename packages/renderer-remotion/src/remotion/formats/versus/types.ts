import type { versusStyle } from "@studio/formats";

export type Content = versusStyle.VersusSpec;
export type Scene = versusStyle.VersusScene;
export type Side = versusStyle.Side;
export type SideKey = "a" | "b";
export type FontKey = Side["font"];
export type MotifKey = Side["motif"];
export type IconKey = (typeof versusStyle.VERSUS_ICONS)[number];
export type HookScene = versusStyle.VersusSceneOf<"hook">;
export type IntroScene = versusStyle.VersusSceneOf<"intro">;
export type RoundScene = versusStyle.VersusSceneOf<"round">;
export type VerdictScene = versusStyle.VersusSceneOf<"verdict">;
export type CtaScene = versusStyle.VersusSceneOf<"cta">;

import type { Timeline } from "../../shared/timeline";
/** The scene timeline plus the frames at which each round's point is awarded. */
export type VersusTimeline = Timeline<Scene> & { points: { frame: number; winner: SideKey }[] };
