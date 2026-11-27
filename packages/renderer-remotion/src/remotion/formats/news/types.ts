import type { Image, newsFormat } from "@studio/formats";

export type NewsContent = newsFormat.NewsSpec;
export type NewsScene = newsFormat.NewsScene;
export type NewsImage = Image;
export type NewsIconKey = (typeof newsFormat.NEWS_ICONS)[number];
export type NewsHeadlineScene = newsFormat.NewsSceneOf<"headline">;
export type NewsProfileScene = newsFormat.NewsSceneOf<"profile">;
export type NewsPhotoScene = newsFormat.NewsSceneOf<"photo">;
export type NewsStatScene = newsFormat.NewsSceneOf<"stat">;
export type NewsChartScene = newsFormat.NewsSceneOf<"chart">;
export type NewsTimelineScene = newsFormat.NewsSceneOf<"timeline">;
export type NewsQuoteScene = newsFormat.NewsSceneOf<"quote">;
export type NewsClosingScene = newsFormat.NewsSceneOf<"closing">;
