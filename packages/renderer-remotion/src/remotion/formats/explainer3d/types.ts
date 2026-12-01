import type { explainer3dFormat } from "@studio/formats";
import type { TimedLine } from "../../shared/timeline";

export type E3Content = explainer3dFormat.Explainer3dSpec;
export type E3Scene = explainer3dFormat.Explainer3dScene;
export type E3SceneOf<T extends E3Scene["type"]> = explainer3dFormat.Explainer3dSceneOf<T>;
export type E3Theme = explainer3dFormat.Explainer3dTheme;
export type E3SceneProps<T extends E3Scene["type"]> = { scene: E3SceneOf<T>; lines: TimedLine[]; duration: number; t: E3Theme };
