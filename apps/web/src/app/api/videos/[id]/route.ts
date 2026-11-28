// Live data for the video page: polled by the client while it is open.

import { requireApiCtx } from "@/server/context";
import { getVideoOrThrow } from "@/server/core/pipeline";
import { videoDetailView } from "@/server/core/views";
import { handle } from "@/server/http/respond";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireApiCtx();
    const { id } = await params;
    const video = await getVideoOrThrow(ctx, decodeURIComponent(id));
    const view = await videoDetailView(ctx, video);
    return Response.json(view, { headers: { "cache-control": "no-store" } });
  });
}
