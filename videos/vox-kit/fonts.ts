// Loads the kit's three faces (OFL fonts, shipped in ./fonts) before the first
// frame renders. Call useKitFonts() once at the top of the composition.
//   grotesk: Inter Tight (variable 100-900)  -> titles, headlines, captions
//   serif:   Source Serif 4 (variable, + italic) -> labels on maps and diagrams
//   mono:    IBM Plex Mono 400/500 -> sub-labels, tags, sources

import { useState } from "react";
import { continueRender, delayRender } from "remotion";
import grotesk from "./fonts/InterTight-var.woff2";
import serif from "./fonts/SourceSerif4-var.woff2";
import serifItalic from "./fonts/SourceSerif4-Italic-var.woff2";
import mono400 from "./fonts/IBMPlexMono-400.woff2";
import mono500 from "./fonts/IBMPlexMono-500.woff2";

const FACES: [string, string, FontFaceDescriptors][] = [
  ["Kit Grotesk", grotesk, { weight: "100 900" }],
  ["Kit Serif", serif, { weight: "200 900" }],
  ["Kit Serif", serifItalic, { weight: "200 900", style: "italic" }],
  ["Kit Mono", mono400, { weight: "400" }],
  ["Kit Mono", mono500, { weight: "500" }],
];

let loading: Promise<void> | null = null;
const loadAll = () => {
  if (!loading) {
    loading = Promise.all(
      FACES.map(async ([family, url, desc]) => {
        const face = new FontFace(family, `url(${url}) format("woff2")`, desc);
        await face.load();
        (document.fonts as unknown as { add: (f: FontFace) => void }).add(face);
      }),
    ).then(() => undefined);
  }
  return loading;
};

export const useKitFonts = () => {
  useState(() => {
    const h = delayRender("vox-kit fonts");
    loadAll()
      .then(() => continueRender(h))
      .catch((e) => {
        console.error(e);
        continueRender(h);
      });
    return h;
  });
};
