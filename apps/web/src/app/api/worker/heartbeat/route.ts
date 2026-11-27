import { HeartbeatRequestSchema } from "@studio/contracts";
import { heartbeat } from "@/server/core/jobs";
import { authenticateWorker } from "@/server/core/workers";
import { handle, readJson } from "@/server/http/respond";

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await authenticateWorker(request);
    const body = await readJson(request, HeartbeatRequestSchema);
    return heartbeat(auth, body.capabilities, body.runningJobIds);
  });
}
