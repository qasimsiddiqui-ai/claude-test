import type { Image, newsStyle } from "@studio/formats";

export type NewsContent = newsStyle.NewsSpec;
export type NewsScene = newsStyle.NewsScene;
export type NewsImage = Image;
export type NewsIconKey = (typeof newsStyle.NEWS_ICONS)[number];
export type NewsHeadlineScene = newsStyle.NewsSceneOf<"headline">;
export type NewsProfileScene = newsStyle.NewsSceneOf<"profile">;
export type NewsPhotoScene = newsStyle.NewsSceneOf<"photo">;
export type NewsStatScene = newsStyle.NewsSceneOf<"stat">;
export type NewsChartScene = newsStyle.NewsSceneOf<"chart">;
export type NewsTimelineScene = newsStyle.NewsSceneOf<"timeline">;
export type NewsQuoteScene = newsStyle.NewsSceneOf<"quote">;
export type NewsClosingScene = newsStyle.NewsSceneOf<"closing">;
