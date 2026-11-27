import { CreateAssetRequestSchema } from "@studio/contracts";
import { createJobAsset } from "@/server/core/jobs";
import { authenticateWorker } from "@/server/core/workers";
import { handle, readJson } from "@/server/http/respond";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const auth = await authenticateWorker(request);
    const body = await readJson(request, CreateAssetRequestSchema);
    return createJobAsset(auth, (await params).id, body);
  });
}
