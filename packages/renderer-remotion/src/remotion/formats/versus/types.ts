import type { versusFormat } from "@studio/formats";

export type Content = versusFormat.VersusSpec;
export type Scene = versusFormat.VersusScene;
export type Side = versusFormat.Side;
export type SideKey = "a" | "b";
export type FontKey = Side["font"];
export type MotifKey = Side["motif"];
export type IconKey = (typeof versusFormat.VERSUS_ICONS)[number];
export type HookScene = versusFormat.VersusSceneOf<"hook">;
export type IntroScene = versusFormat.VersusSceneOf<"intro">;
export type RoundScene = versusFormat.VersusSceneOf<"round">;
export type VerdictScene = versusFormat.VersusSceneOf<"verdict">;
export type CtaScene = versusFormat.VersusSceneOf<"cta">;

import type { Timeline } from "../../shared/timeline";
/** The scene timeline plus the frames at which each round's point is awarded. */
export type VersusTimeline = Timeline<Scene> & { points: { frame: number; winner: SideKey }[] };
