// Problems specific to this renderer, on the plain spec (no React): a style
// version it cannot draw. Text fit is checked by each style itself, on the
// same per-size boxes the compositions use (`layout.ts` in the style).

import type { Issue, VideoSpec } from "@studio/video-spec";
import { SUPPORTED_STYLES } from "./remotion/supported";

export const checkLayout = (spec: VideoSpec): Issue[] => {
  const supported = SUPPORTED_STYLES.find((f) => f.id === spec.format.id);
  if (!supported || !supported.versions.includes(spec.format.version))
    return [
      {
        severity: "error",
        code: "renderer.unsupported_style",
        message: `The Remotion renderer cannot draw style ${spec.format.id} v${spec.format.version}. Update the worker.`,
        path: ["format"],
      },
    ];
  return [];
};
