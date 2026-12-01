import type { Explainer3dSpec } from "./schema";

// China's Tiangong space station, in 3D. Uses the fixture images of
// @studio/renderer-remotion. Facts as checked on 29 November 2026:
// - Modules, launch dates and site, orbit (386-392 km, 41.47 deg) and mass
//   (~100,000 kg with visiting craft): Wikipedia, "Tiangong space station".
// - Station masses (Skylab 77,088 kg, Mir 129,700 kg, ISS 450,000 kg,
//   Tiangong 100,000 kg): Wikipedia, "List of space stations".
// - Shenzhou crews on Long March-2F from Jiuquan; Wentian lab experiments:
//   as in the listicle example.
export const explainer3dExample: Explainer3dSpec = {
  specVersion: 1,
  format: { id: "explainer3d", version: 1 },
  meta: {
    title: "Tiangong in 3D",
    fps: 30,
    width: 1080,
    height: 1920,
    timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 },
    topicTag: "TIANGONG",
    theme: { bg: "#04060d", deep: "#132447", accent: "#4cc9ff", accent2: "#ff8a3d", light: "#e8efff" },
  },
  scenes: [
    {
      id: "hook",
      type: "hook",
      kicker: "Explained in 3D",
      title: "Tiangong\nin *3D*",
      image: { src: "asset:tiangong-station-render", label: "Render: Tiangong space station", focus: "50% 48%" },
      lines: [{ id: "hook-1", text: "This is *Tiangong*, China's space station, in 3D." }],
    },
    {
      id: "modules",
      type: "layers",
      title: "Three *modules*",
      layers: [
        { label: "Mengtian", detail: "Lab module, October 2022" },
        { label: "Wentian", detail: "Lab module, July 2022" },
        { label: "Tianhe", detail: "Core module, April 2021" },
      ],
      lines: [
        { id: "modules-1", text: "It is built from *three* big modules." },
        { id: "modules-2", text: "Tianhe, the core, launched in April 2021.", cue: "item3" },
        { id: "modules-3", text: "The Wentian lab module followed in July 2022.", cue: "item2" },
        { id: "modules-4", text: "Mengtian, the second lab, came in October.", cue: "item1" },
      ],
    },
    {
      id: "orbit",
      type: "globe",
      title: "From *Wenchang*\nto orbit",
      place: { label: "Wenchang", lat: 19.61, lon: 110.95 },
      orbit: { inclination: 41.47, label: "Tiangong" },
      caption: "About 390 km up, tilted 41.5° to the equator.",
      facts: [
        { label: "Altitude", value: "~390 km" },
        { label: "Inclination", value: "41.5°" },
      ],
      lines: [
        { id: "orbit-1", text: "All three launched from *Wenchang*, on Hainan island." },
        { id: "orbit-2", text: "Now the station circles Earth about 390 km up,", cue: "orbit" },
        { id: "orbit-3", text: "on an orbit tilted *41.5*\u00a0degrees to the equator.", cue: "caption" },
      ],
    },
    {
      id: "mass",
      type: "bars",
      title: "How *heavy*\nis it?",
      unit: "tonnes",
      bars: [
        { label: "Skylab", value: 77.088, display: "77" },
        { label: "Mir", value: 129.7, display: "130" },
        { label: "ISS", value: 450 },
        { label: "Tiangong", value: 100, display: "~100", highlight: true },
      ],
      source: "Source: Wikipedia, List of space stations",
      lines: [
        { id: "mass-1", text: "Mir weighed about 130 tonnes, Skylab about 77." },
        { id: "mass-2", text: "The *ISS* is the giant, at about 450." },
        { id: "mass-3", text: "*Tiangong*, with visiting craft, is about 100.", cue: "highlight" },
      ],
    },
    {
      id: "crews",
      type: "card",
      title: "Crews ride\n*Long March*",
      image: { src: "asset:long-march-2f-cutout", treatment: "cutout", label: "Render: Long March-2F" },
      move: "push",
      caption: "Shenzhou crews launch from Jiuquan on Long March-2F rockets.",
      facts: [
        { label: "Rocket", value: "Long March-2F" },
        { label: "Site", value: "Jiuquan" },
      ],
      lines: [
        { id: "crews-1", text: "Crews fly up on *Shenzhou* spacecraft," },
        { id: "crews-2", text: "launched on Long March-2F rockets from Jiuquan.", cue: "caption" },
      ],
    },
    {
      id: "lab",
      type: "card",
      title: "Inside *Wentian*",
      image: { src: "asset:wentian-lab-interior", label: "Archive: Wentian lab interior", focus: "50% 45%" },
      move: "orbit",
      caption: "Racks of experiments run in microgravity, from biology to materials.",
      lines: [
        { id: "lab-1", text: "Inside, the lab modules hold *experiment* racks." },
        { id: "lab-2", text: "Studies range from biology\nto materials, in microgravity.", cue: "caption" },
      ],
    },
    {
      id: "outro",
      type: "outro",
      kicker: "Your turn",
      question: "Would you\nlive *up there?*",
      credits:
        "Images via Wikimedia Commons: Shujianyang (Tiangong and Long March-2F renders), CC BY-SA 4.0; China Manned Space Engineering Office (Wentian interior), CC BY 4.0.",
      lines: [
        { id: "outro-1", text: "Three modules, a hundred tonnes, and a lab." },
        { id: "outro-2", text: "Would you *live* up there? Tell us below." },
      ],
    },
  ],
};
