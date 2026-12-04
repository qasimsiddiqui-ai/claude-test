// Create a video (same rules as the board's "New video").

import { z } from "zod";
import { SIZES } from "@studio/video-spec";
import { requireApiCtx } from "@/server/context";
import { createVideo } from "@/server/core/pipeline";
import { handle, readJson } from "@/server/http/respond";

const Body = z.object({
  title: z.string().trim().min(1).max(200),
  styleId: z.string().min(1),
  size: z.enum(SIZES).optional(),
  angle: z.string().max(4000).nullable().optional(),
});

export async function POST(request: Request) {
  return handle(async () => {
    // JSON only: a cross-site form post cannot send this content type without a CORS preflight.
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return Response.json({ error: "Send JSON (content-type: application/json)." }, { status: 415 });
    }
    const ctx = await requireApiCtx();
    const body = await readJson(request, Body);
    const video = await createVideo(ctx, body);
    return Response.json({ id: video.id, number: video.number }, { status: 201 });
  });
}
