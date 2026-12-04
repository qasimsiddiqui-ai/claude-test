import type { Metadata } from "next";
import { STEPS } from "@studio/contracts";
import { AccessError, requirePageCtx } from "@/server/context";
import { videoDetailView } from "@/server/core/views";
import { VideoDetail } from "@/components/video/video-detail";
import { VideoNoAccess, VideoNotFound } from "@/components/video/states";
import type { Detail } from "@/components/video/types";
import { styleInfo } from "./style-info";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TABS: readonly string[] = STEPS;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { id } = await params;
    const ctx = await requirePageCtx();
    const video = await ctx.repo.videos.find(decodeURIComponent(id));
    return { title: video ? `#${video.number} ${video.title}` : "Video not found" };
  } catch {
    return { title: "Video" };
  }
}

export default async function VideoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" && TABS.includes(sp.tab) ? sp.tab : null;

  let ctx: Awaited<ReturnType<typeof requirePageCtx>>;
  try {
    ctx = await requirePageCtx();
  } catch (e) {
    if (e instanceof AccessError) return <VideoNoAccess message={e.message} />;
    throw e;
  }

  const ref = decodeURIComponent(id);
  const video = await ctx.repo.videos.find(ref);
  if (!video) return <VideoNotFound reference={ref} />;

  const view = await videoDetailView(ctx, video);

  // Round-trip through JSON so the first render sees exactly what the API returns.
  const initial = JSON.parse(JSON.stringify(view)) as Detail;

  return (
    <VideoDetail
      initial={initial}
      initialTab={tab}
      statics={{
        videoId: video.id,
        currentUserId: ctx.userId,
        archived: Boolean(video.archivedAt),
        styleInfo: styleInfo(video.styleId, video.styleVersion, video.title, video.size),
      }}
    />
  );
}
