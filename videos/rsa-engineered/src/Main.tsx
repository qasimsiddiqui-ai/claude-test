// One frame = one synchronous draw: the three.js engine renders the 3D layer
// (360x640, upscaled nearest-neighbour), then the pixel UI is drawn on top.
// Everything is a function of the frame number, so frames can render in any order.

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import { createEngine } from "./three/engine";
import { drawUI } from "./ui/draw";
import { FPS } from "./timeline";
import { TITLE_FONT } from "./ui/font";
import "./rsa"; // runs the math checks

type Engine = ReturnType<typeof createEngine>;

const workshopAt = (t: number) => (t < 3.2 ? 1 : t < 3.8 ? 1 - (t - 3.2) / 0.6 : t < 34.6 ? 0 : Math.min(1, (t - 34.6) / 1.0));

export const Main: React.FC = () => {
  const frame = useCurrentFrame();
  const glRef = useRef<HTMLCanvasElement>(null);
  const uiRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [handle] = useState(() => delayRender("fonts + first frame"));
  const frameHandle = useRef<number | null>(null);

  useEffect(() => {
    document.fonts.load(`bold 20px ${TITLE_FONT}`).then(() => setFontsReady(true));
  }, []);

  useLayoutEffect(() => {
    if (!fontsReady || !glRef.current || !uiRef.current) return;
    if (!engine.current) engine.current = createEngine(glRef.current);
    const t = frame / FPS;
    const projected = engine.current.render(t);
    const ctx = uiRef.current.getContext("2d")!;
    drawUI(ctx, t, projected, { workshop: workshopAt(t) });
    if (frameHandle.current === null) {
      frameHandle.current = handle;
      continueRender(handle);
    }
  }, [frame, fontsReady, handle]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#0A112D" }}>
      <canvas ref={glRef} width={1080} height={1920} style={{ position: "absolute", width: 1080, height: 1920 }} />
      <canvas ref={uiRef} width={1080} height={1920} style={{ position: "absolute", width: 1080, height: 1920 }} />
    </AbsoluteFill>
  );
};
