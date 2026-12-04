// Size limits a render must keep. Plain module, no Remotion: tested on its own.

/**
 * Renders are uploaded to the app in one request, which takes up to 95 MiB
 * (Workers request bodies stop at 100 MB; MAX_UPLOAD_BYTES in the app's
 * media.ts). Keep a margin for the container and the audio track.
 */
export const RENDER_MAX_BYTES = 90 * 1024 * 1024;

/**
 * The x264 rate cap that keeps a `durationSec` render under `maxBytes`, with
 * room for an audio track of `audioKbps`: `-maxrate` and `-bufsize` alongside
 * the CRF. Short videos get a cap far above what the CRF produces, so only
 * long ones (a 12-minute 16:9 Paper video, about 200 MB at CRF 18) trade
 * quality for size.
 */
export function encodingCap(durationSec: number, maxBytes = RENDER_MAX_BYTES, audioKbps = 320): { encodingMaxRate: `${number}k`; encodingBufferSize: `${number}k` } {
  const seconds = Math.max(1, durationSec);
  const videoBits = maxBytes * 8 * 0.92 - audioKbps * 1000 * seconds;
  const kbps = Math.max(300, Math.floor(videoBits / seconds / 1000));
  return { encodingMaxRate: `${kbps}k`, encodingBufferSize: `${kbps * 2}k` };
}
