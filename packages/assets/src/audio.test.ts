import { describe, expect, it } from "vitest";
import { inspectAudio } from "./audio";
import { wavBytes } from "./fixtures";

/** MPEG-1 layer III, 128 kbit/s, 44.1 kHz frames (417 bytes each), after an ID3v2 tag; optionally with a Xing header. */
function mp3Bytes(frames: number, xing: boolean) {
  const id3 = [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 10, ...new Array(10).fill(0)];
  const out = new Uint8Array(id3.length + frames * 417);
  out.set(id3, 0);
  for (let f = 0; f < frames; f++) out.set([0xff, 0xfb, 0x90, 0x00], id3.length + f * 417);
  if (xing) {
    const x = id3.length + 4 + 32;
    out.set([0x58, 0x69, 0x6e, 0x67, 0, 0, 0, 1], x);
    new DataView(out.buffer).setUint32(x + 8, frames, false);
  }
  return out;
}

function oggPage(granule: bigint, payload: number[], first: boolean) {
  const b = new Uint8Array(28 + payload.length);
  b.set([0x4f, 0x67, 0x67, 0x53, 0, first ? 2 : 4]);
  new DataView(b.buffer).setBigInt64(6, granule, true);
  b[26] = 1;
  b[27] = payload.length;
  b.set(payload, 28);
  return b;
}

function oggVorbis(seconds: number, rate = 44100) {
  const id = [1, ..."vorbis"].map((c) => (typeof c === "string" ? c.charCodeAt(0) : c));
  const head = [...id, 0, 0, 0, 0, 2, rate & 0xff, (rate >> 8) & 0xff, (rate >> 16) & 0xff, 0, 0, 0, 0, 0];
  return new Uint8Array([...oggPage(0n, head, true), ...oggPage(-1n, [1, 2, 3], false), ...oggPage(BigInt(Math.round(seconds * rate)), [4, 5, 6], false)]);
}

function oggOpus(seconds: number) {
  const head = [..."OpusHead"].map((c) => c.charCodeAt(0)).concat([1, 2, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0]);
  return new Uint8Array([...oggPage(0n, head, true), ...oggPage(BigInt(Math.round(seconds * 48000) + 312), [0], false)]);
}

describe("audio files", () => {
  it("measures a WAV from its data chunk", () => {
    const r = inspectAudio(wavBytes(2.5), "audio/wav");
    expect(r.ok).toBe(true);
    expect(r.summary).toMatchObject({ format: "wav", codec: "PCM 16-bit", durationMs: 2500, sampleRate: 8000, channels: 1, lengthFrom: "header" });
  });

  it("measures an MP3 from its Xing frame count, or estimates from the bitrate", () => {
    const exact = inspectAudio(mp3Bytes(100, true), "audio/mpeg");
    expect(exact.summary).toMatchObject({ format: "mp3", codec: "MPEG-1 layer III", bitrate: 128, sampleRate: 44100, lengthFrom: "header" });
    expect(exact.summary!.durationMs).toBe(Math.round((100 * 1152 * 1000) / 44100));
    const cbr = inspectAudio(mp3Bytes(100, false), "audio/mpeg");
    expect(cbr.summary!.lengthFrom).toBe("estimate");
    expect(Math.abs(cbr.summary!.durationMs - 2612)).toBeLessThan(10);
    expect(cbr.issues.map((i) => i.code)).toEqual(["audio.length_estimate"]);
  });

  it("measures Ogg Vorbis and Opus from the last page", () => {
    expect(inspectAudio(oggVorbis(3), "audio/ogg").summary).toMatchObject({ format: "ogg", codec: "Vorbis", durationMs: 3000, sampleRate: 44100, channels: 2 });
    expect(inspectAudio(oggOpus(1.5), "audio/ogg").summary).toMatchObject({ codec: "Opus", durationMs: 1500 });
  });

  it("refuses a type mismatch, other formats, empty and overlong files", () => {
    expect(inspectAudio(wavBytes(1), "audio/mpeg").issues[0]!.code).toBe("audio.type_mismatch");
    expect(inspectAudio(new TextEncoder().encode("<html></html>"), "audio/wav").issues[0]!.code).toBe("audio.format");
    expect(inspectAudio(wavBytes(0), "audio/wav").issues[0]!.code).toBe("audio.empty");
    expect(inspectAudio(wavBytes(20, 100), "audio/wav", { maxBytes: 1e9, maxSeconds: 10, warnSeconds: 5 }).issues[0]!.code).toBe("audio.too_long");
    expect(inspectAudio(wavBytes(1), "audio/wav", { maxBytes: 100, maxSeconds: 10, warnSeconds: 5 }).issues[0]!.code).toBe("audio.too_large");
  });
});
