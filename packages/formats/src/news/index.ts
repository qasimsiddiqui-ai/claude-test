import { newId } from "@studio/video-spec";
import { LEGACY_NARRATION } from "../shared/style";
import type { CameraMove, StyleSource } from "../types";
import { checkNews, NEWS_LENGTH, NEWS_TARGET } from "./checks";
import { newsExample } from "./example";
import { newsGuide } from "./guide";
import { DEFAULT_NEWS_THEME, NEWS_ID, NEWS_VERSION, NewsSpecSchema, type NewsSpec } from "./schema";

export * from "./schema";
export { checkNews } from "./checks";
export { newsExample } from "./example";

/** Its scenes move on fixed animations; it offers no camera moves to pick. */
const CAMERA_MOVES: CameraMove[] = [];

export const news: StyleSource<NewsSpec> = {
  id: NEWS_ID,
  version: NEWS_VERSION,
  name: "News explainer",
  description: "A 30-45 s explainer of one news story: a hook, the story in short visual beats (who, what happened, key numbers, a quote), and a closing question with image credits.",
  status: "published",
  legacy: true,
  // The old formats draw only 9:16 (their renderer's layouts are vertical).
  sizes: [{ size: "9:16", lengthSeconds: NEWS_LENGTH, targetSeconds: NEWS_TARGET }],
  cameraMoves: CAMERA_MOVES,
  sound: { narration: LEGACY_NARRATION, musicTags: ["news", "pulse", "tension", "minimal"], effectTags: ["whoosh", "tick", "impact"] },
  schema: NewsSpecSchema,
  guide: newsGuide,
  example: newsExample,
  check: checkNews,
  newSpec: (title) => ({
    specVersion: 1,
    format: { id: NEWS_ID, version: NEWS_VERSION },
    meta: {
      title,
      fps: 30,
      width: 1080,
      height: 1920,
      timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 },
      topicTag: title.toUpperCase().slice(0, 24),
      theme: DEFAULT_NEWS_THEME,
    },
    scenes: [
      { id: newId("sc"), type: "headline", kicker: "News", title: title.slice(0, 60), lines: [{ id: newId("ln"), text: `${title.slice(0, 80)}.` }] },
      {
        id: newId("sc"),
        type: "closing",
        question: "What do\nyou *think?*",
        credits: "No images used yet.",
        lines: [{ id: newId("ln"), text: "What do you think? Tell us below." }],
      },
    ],
  }),
};
