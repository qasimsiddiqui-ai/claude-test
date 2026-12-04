import type { listicleStyle } from "@studio/formats";
import type { TimedLine } from "../../shared/timeline";

export type ListContent = listicleStyle.ListicleSpec;
export type ListScene = listicleStyle.ListicleScene;
export type ListHookScene = listicleStyle.ListicleSceneOf<"hook">;
export type ListItemScene = listicleStyle.ListicleSceneOf<"item">;
export type ListOutroScene = listicleStyle.ListicleSceneOf<"outro">;
export type ListSceneProps<S> = { scene: S; lines: TimedLine[]; duration: number; content: ListContent };
