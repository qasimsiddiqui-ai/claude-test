import { ProgressRequestSchema } from "@studio/contracts";
import { reportProgress } from "@/server/core/jobs";
import { authenticateWorker } from "@/server/core/workers";
import { handle, readJson } from "@/server/http/respond";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const auth = await authenticateWorker(request);
    const body = await readJson(request, ProgressRequestSchema);
    return reportProgress(auth, (await params).id, body.progress, body.message);
  });
}
