import type { listicleFormat } from "@studio/formats";
import type { TimedLine } from "../../shared/timeline";

export type ListContent = listicleFormat.ListicleSpec;
export type ListScene = listicleFormat.ListicleScene;
export type ListHookScene = listicleFormat.ListicleSceneOf<"hook">;
export type ListItemScene = listicleFormat.ListicleSceneOf<"item">;
export type ListOutroScene = listicleFormat.ListicleSceneOf<"outro">;
export type ListSceneProps<S> = { scene: S; lines: TimedLine[]; duration: number; content: ListContent };
