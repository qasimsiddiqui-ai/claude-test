import React from "react";
import { Composition } from "remotion";
import { Main } from "./Main";
import { FPS, T } from "./timeline";

export const Root: React.FC = () => (
  <Composition id="GatesFarmland" component={Main} durationInFrames={T.totalFrames} fps={FPS} width={1080} height={1920} />
);
