import type { WorkerConfig } from "../config";
import type { Logger } from "../log";
import { FakeTtsProvider } from "./fake";
import { HttpTtsProvider } from "./http";
import type { WorkerTtsProvider } from "./types";

export type { WorkerTtsProvider } from "./types";
export { FakeTtsProvider } from "./fake";
export { HttpTtsProvider } from "./http";

export function createTtsProvider(config: Pick<WorkerConfig, "ttsProvider" | "ttsUrl">, log: Logger): WorkerTtsProvider {
  return config.ttsProvider === "fake" ? new FakeTtsProvider() : new HttpTtsProvider(config.ttsUrl, log.child("tts"));
}
