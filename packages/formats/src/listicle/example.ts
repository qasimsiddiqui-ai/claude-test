import type { ListicleSpec } from "./schema";

// A three-item countdown about China's Tiangong space station. Uses the same
// images as the news example (fixtures of @studio/renderer-remotion).
export const listicleExample: ListicleSpec = {
  specVersion: 1,
  format: { id: "listicle", version: 1 },
  meta: {
    title: "Tiangong in three facts",
    fps: 30,
    width: 1080,
    height: 1920,
    timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 },
    topicTag: "TIANGONG",
    theme: { bg: "#070b16", deep: "#1b2340", accent: "#ffcc33", accent2: "#ff7a59", light: "#e6ecff", backdrop: "stars" },
  },
  scenes: [
    {
      id: "hook",
      type: "hook",
      kicker: "Top 3",
      title: "Tiangong\nin *3*\nfacts",
      background: {
        src: "asset:tiangong-station-render",
        label: "Render: Tiangong space station",
        focus: "50% 45%",
        zoom: [1.05, 1.15],
      },
      lines: [{ id: "hook-1", text: "Three things to know about China's *Tiangong* station." }],
    },
    {
      id: "item-3",
      type: "item",
      rank: 3,
      title: "Three *modules*",
      detail: "Tianhe is the core. Wentian and Mengtian are the two lab modules.",
      image: {
        src: "asset:tiangong-station-render",
        treatment: "duotone",
        label: "Render: Tiangong space station",
        focus: "50% 50%",
        zoom: [1.2, 1.3],
      },
      facts: [
        { label: "Core", value: "Tianhe" },
        { label: "Labs", value: "Wentian, Mengtian" },
      ],
      lines: [
        { id: "item-3-1", text: "Number three: it is built from *three* modules." },
        { id: "item-3-2", text: "The core, Tianhe, launched in April\u00a02021.", cue: "detail" },
        { id: "item-3-3", text: "Its two lab modules followed in 2022." },
      ],
    },
    {
      id: "item-2",
      type: "item",
      rank: 2,
      title: "Shenzhou *crews*",
      detail: "Crews ride Shenzhou spacecraft, launched on Long March-2F rockets.",
      image: {
        src: "asset:long-march-2f-cutout",
        treatment: "cutout",
        label: "Render: Long March-2F",
      },
      facts: [
        { label: "Rocket", value: "Long March-2F" },
        { label: "Launch site", value: "Jiuquan" },
      ],
      lines: [
        { id: "item-2-1", text: "Number two: crews arrive on *Shenzhou* spacecraft," },
        { id: "item-2-2", text: "launched on Long\u00a0March-2F rockets from Jiuquan.", cue: "detail" },
      ],
    },
    {
      id: "item-1",
      type: "item",
      rank: 1,
      title: "A lab in *orbit*",
      detail: "The lab modules host experiments in microgravity, from biology to materials.",
      image: {
        src: "asset:wentian-lab-interior",
        label: "Archive: Wentian lab interior",
        focus: "50% 40%",
      },
      facts: [{ label: "Lab module", value: "Wentian" }],
      lines: [
        { id: "item-1-1", text: "And number one: it is a *laboratory*." },
        { id: "item-1-2", text: "Its lab modules host experiments in microgravity.", cue: "detail" },
      ],
    },
    {
      id: "outro",
      type: "outro",
      kicker: "Your turn",
      question: "Would you\nwork up\n*there?*",
      background: {
        src: "asset:shenzhou-13-launch-archive",
        label: "Archive: Shenzhou-13 launch, 2021",
        focus: "72% 40%",
        zoom: [1.1, 1.2],
      },
      credits:
        "Images via Wikimedia Commons: Shujianyang (Tiangong and Long March-2F renders), CC BY-SA 4.0; China Manned Space Engineering Office, CC BY 4.0; ForrestXYC, edited by Ib, CC BY-SA 4.0.",
      lines: [
        { id: "outro-1", text: "Three modules, Shenzhou crews and a lab." },
        { id: "outro-2", text: "Would you work up there? Tell us below." },
      ],
    },
  ],
};
