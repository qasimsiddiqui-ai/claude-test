import type { TtsProvider } from "@studio/video-spec";

/** A TtsProvider plus the speech-to-text check the worker runs on every clip. */
export interface WorkerTtsProvider extends TtsProvider {
  /**
   * Text heard in `file` (the provider's raw output). `expectedText` is only a
   * hint for providers that cannot listen (fake). Null when no speech-to-text
   * is available, in which case the clip is accepted without a score.
   */
  transcribe(file: string, expectedText: string, signal?: AbortSignal): Promise<string | null>;
  /** One line for logs and `--check`, e.g. "kokoro on cuda (RTX 4070)". */
  describe(): Promise<string>;
  /** Release processes or models (worker shutdown). */
  close?(): Promise<void>;
}

/** Duration of a PCM WAV from its header, or null if it is not a plain RIFF/WAVE file. */
export function wavDurationMs(buf: Uint8Array): number | null {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tag = (o: number) => String.fromCharCode(buf[o]!, buf[o + 1]!, buf[o + 2]!, buf[o + 3]!);
  if (buf.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let byteRate = 0;
  for (let o = 12; o + 8 <= buf.byteLength; ) {
    const id = tag(o);
    const size = view.getUint32(o + 4, true);
    if (id === "fmt ") byteRate = view.getUint32(o + 16, true);
    if (id === "data") {
      if (!byteRate) return null;
      // Streaming writers put 0 or 0xFFFFFFFF here; fall back to the bytes present.
      const dataBytes = size === 0 || size === 0xffffffff ? buf.byteLength - (o + 8) : Math.min(size, buf.byteLength - (o + 8));
      return Math.round((dataBytes / byteRate) * 1000);
    }
    o += 8 + size + (size % 2);
  }
  return null;
}
