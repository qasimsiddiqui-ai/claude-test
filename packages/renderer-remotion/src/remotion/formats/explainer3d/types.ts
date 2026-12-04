import type { explainer3dStyle } from "@studio/formats";
import type { TimedLine } from "../../shared/timeline";

export type E3Content = explainer3dStyle.Explainer3dSpec;
export type E3Scene = explainer3dStyle.Explainer3dScene;
export type E3SceneOf<T extends E3Scene["type"]> = explainer3dStyle.Explainer3dSceneOf<T>;
export type E3Theme = explainer3dStyle.Explainer3dTheme;
export type E3SceneProps<T extends E3Scene["type"]> = { scene: E3SceneOf<T>; lines: TimedLine[]; duration: number; t: E3Theme };
