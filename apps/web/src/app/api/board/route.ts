import { requireApiCtx } from "@/server/context";
import { boardView } from "@/server/core/views";
import { handle } from "@/server/http/respond";

/** Board read model, polled by the board page. */
export async function GET() {
  return handle(async () => {
    const ctx = await requireApiCtx();
    const view = await boardView(ctx);
    return Response.json(view, { headers: { "cache-control": "no-store" } });
  });
}
