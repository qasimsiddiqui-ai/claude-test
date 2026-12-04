import type { WorkerConfig } from "../config";
import type { Logger } from "../log";
import { FakeTtsProvider } from "./fake";
import { HttpTtsProvider } from "./http";
import { KokoroTtsProvider } from "./kokoro";
import type { WorkerTtsProvider } from "./types";

export type { WorkerTtsProvider } from "./types";
export { FakeTtsProvider } from "./fake";
export { HttpTtsProvider } from "./http";
export { KokoroTtsProvider } from "./kokoro";

export function createTtsProvider(config: Pick<WorkerConfig, "ttsProvider" | "ttsUrl" | "kokoro">, log: Logger): WorkerTtsProvider {
  if (config.ttsProvider === "fake") return new FakeTtsProvider();
  if (config.ttsProvider === "kokoro") return new KokoroTtsProvider(config.kokoro, log.child("kokoro"));
  return new HttpTtsProvider(config.ttsUrl, log.child("tts"));
}
