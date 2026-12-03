// The corner logo bug: the channel handle in a semi-transparent italic serif,
// top-right, on every frame except full black. Change the handle in HANDLE.

import React from "react";
import { FONT } from "./tokens";

export const HANDLE = "@SHORTS.STUDIO";

export const LogoBug: React.FC<{ light?: boolean; opacity?: number }> = ({ light = false, opacity = 1 }) => (
  <div
    style={{
      position: "absolute",
      right: 48,
      top: 64,
      fontFamily: FONT.serif,
      fontStyle: "italic",
      fontWeight: 700,
      fontSize: 34,
      letterSpacing: 1,
      color: light ? "rgba(60,60,60,0.35)" : "rgba(255,255,255,0.62)",
      opacity,
    }}
  >
    {HANDLE}
  </div>
);
