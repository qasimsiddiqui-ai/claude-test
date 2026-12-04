// Whether a worker is online, judged from its last heartbeat.

import type { WorkerRow } from "@studio/db";

export const ONLINE_WINDOW_MS = 60_000;

export function isOnline(w: Pick<WorkerRow, "lastSeenAt">) {
  return Boolean(w.lastSeenAt && Date.now() - new Date(w.lastSeenAt).getTime() < ONLINE_WINDOW_MS);
}
