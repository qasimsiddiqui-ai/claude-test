import { requireApiCtx } from "@/server/context";
import { overviewView } from "@/server/core/views";
import { handle } from "@/server/http/respond";

/** Overview read model, polled by the home page. */
export async function GET() {
  return handle(async () => {
    const ctx = await requireApiCtx();
    const view = await overviewView(ctx);
    return Response.json(view, { headers: { "cache-control": "no-store" } });
  });
}
