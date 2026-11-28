import type { Metadata } from "next";
import type { WorkerCapabilities } from "@studio/contracts";
import { AccessError, requirePageCtx } from "@/server/context";
import { enabledFormats } from "@/server/core/pipeline";
import { videoDetailView } from "@/server/core/views";
import { VideoDetail } from "@/components/video/video-detail";
import { VideoNoAccess, VideoNotFound } from "@/components/video/states";
import type { Detail, VoiceOption } from "@/components/video/types";
import { formatInfo } from "./format-info";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TABS = ["idea", "research", "script", "images", "audio", "video", "final"];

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

  const [view, formats, workers] = await Promise.all([
    videoDetailView(ctx, video),
    enabledFormats(ctx),
    ctx.repo.workers.list(),
  ]);

  // Voices the workspace's PCs offer (deduplicated); the editor also accepts any provider/voice id.
  const voices = new Map<string, VoiceOption>();
  for (const w of workers) {
    const caps = w.capabilities as WorkerCapabilities | null;
    for (const v of caps?.voices ?? []) voices.set(`${v.provider}:${v.id}`, { provider: v.provider, id: v.id, name: v.name, language: v.language });
  }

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
        format: formatInfo(video.formatId, video.formatVersion, video.title),
        formats: formats.map((f) => ({ id: f.id, name: f.name })),
        voices: [...voices.values()],
      }}
    />
  );
}
