// Audio files (WAV, MP3, Ogg Vorbis/Opus): the format is read from the bytes,
// must match the declared type, and the length is measured from the headers
// (WAV data size, the MP3 Xing/VBRI frame count or the CBR bitrate, the last
// Ogg page's granule position). Nothing is decoded. Web APIs only.

import { error, warning, kb, type AssetIssue } from "./issues";

export const AUDIO_LIMITS = { maxBytes: 25 * 1024 * 1024, maxSeconds: 15 * 60, warnSeconds: 6 * 60 };
export type AudioLimits = typeof AUDIO_LIMITS;

export type AudioFormat = "wav" | "mp3" | "ogg";
export const AUDIO_CONTENT_TYPES: Record<AudioFormat, string[]> = {
  wav: ["audio/wav", "audio/x-wav", "audio/wave"],
  mp3: ["audio/mpeg", "audio/mp3"],
  ogg: ["audio/ogg", "audio/opus"],
};

export type AudioSummary = {
  format: AudioFormat;
  codec: string;
  durationMs: number;
  sampleRate: number;
  channels: number;
  /** kbit/s, for MP3. */
  bitrate: number | null;
  /** How the length was found: exact from the header, or estimated from the bitrate. */
  lengthFrom: "header" | "estimate";
};
export type AudioResult = { ok: boolean; issues: AssetIssue[]; summary: AudioSummary | null };

class AudioError extends Error {}

const ascii = (b: Uint8Array, o: number, n: number) => (o + n <= b.length ? String.fromCharCode(...b.subarray(o, o + n)) : "");
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export function detectAudio(b: Uint8Array): AudioFormat | null {
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE") return "wav";
  if (ascii(b, 0, 4) === "OggS") return "ogg";
  if (ascii(b, 0, 3) === "ID3" || findMp3Frame(b, 0, 2048) !== null) return "mp3";
  return null;
}

function wav(b: Uint8Array): AudioSummary {
  const v = dv(b);
  let o = 12;
  let fmt: { codec: number; channels: number; sampleRate: number; byteRate: number; bits: number } | null = null;
  let dataSize: number | null = null;
  while (o + 8 <= b.length) {
    const id = ascii(b, o, 4);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      if (size < 16 || o + 8 + 16 > b.length) throw new AudioError("The WAV fmt chunk is too short.");
      fmt = { codec: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), sampleRate: v.getUint32(o + 12, true), byteRate: v.getUint32(o + 16, true), bits: v.getUint16(o + 22, true) };
    } else if (id === "data") {
      dataSize = Math.min(size, b.length - (o + 8));
      break;
    }
    o += 8 + size + (size & 1);
  }
  if (!fmt) throw new AudioError("The WAV has no fmt chunk.");
  if (dataSize === null) throw new AudioError("The WAV has no data chunk.");
  if (!fmt.byteRate || !fmt.sampleRate || !fmt.channels) throw new AudioError("The WAV header has a zero rate or channel count.");
  const codec = fmt.codec === 1 ? `PCM ${fmt.bits}-bit` : fmt.codec === 3 ? "float" : fmt.codec === 0xfffe ? "PCM (extensible)" : `codec ${fmt.codec}`;
  return { format: "wav", codec, durationMs: Math.round((dataSize / fmt.byteRate) * 1000), sampleRate: fmt.sampleRate, channels: fmt.channels, bitrate: null, lengthFrom: "header" };
}

// ------------------------------------------------------------------- MP3
const BITRATES: Record<string, number[]> = {
  "1-1": [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  "1-2": [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  "2-1": [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  "2-2": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

type Mp3Frame = { at: number; length: number; bitrate: number; sampleRate: number; samples: number; channels: number; mpeg1: boolean; layer: number };

function mp3Header(b: Uint8Array, o: number): Mp3Frame | null {
  if (o + 4 > b.length || b[o] !== 0xff || (b[o + 1]! & 0xe0) !== 0xe0) return null;
  const ver = (b[o + 1]! >> 3) & 3;
  const layerBits = (b[o + 1]! >> 1) & 3;
  if (ver === 1 || layerBits === 0) return null;
  const layer = 4 - layerBits;
  const brIdx = b[o + 2]! >> 4;
  const srIdx = (b[o + 2]! >> 2) & 3;
  if (brIdx === 0 || brIdx === 15 || srIdx === 3) return null;
  const mpeg1 = ver === 3;
  const bitrate = BITRATES[`${mpeg1 ? 1 : 2}-${layer}`]![brIdx]!;
  const sampleRate = RATES[ver]![srIdx]!;
  const pad = (b[o + 2]! >> 1) & 1;
  const samples = layer === 1 ? 384 : layer === 3 && !mpeg1 ? 576 : 1152;
  const length = layer === 1 ? (Math.floor((12 * bitrate * 1000) / sampleRate) + pad) * 4 : Math.floor(((samples / 8) * bitrate * 1000) / sampleRate) + pad;
  const channels = b[o + 3]! >> 6 === 3 ? 1 : 2;
  return { at: o, length, bitrate, sampleRate, samples, channels, mpeg1, layer };
}

/** The first frame from `from`, confirmed by a second frame right after it. */
function findMp3Frame(b: Uint8Array, from: number, span: number): Mp3Frame | null {
  const end = Math.min(b.length - 4, from + span);
  for (let o = from; o <= end; o++) {
    const f = mp3Header(b, o);
    if (!f) continue;
    const next = f.at + f.length;
    if (next + 4 > b.length || mp3Header(b, next)) return f;
  }
  return null;
}

function mp3(b: Uint8Array): AudioSummary {
  let start = 0;
  if (ascii(b, 0, 3) === "ID3" && b.length >= 10) {
    const size = ((b[6]! & 0x7f) << 21) | ((b[7]! & 0x7f) << 14) | ((b[8]! & 0x7f) << 7) | (b[9]! & 0x7f);
    start = 10 + size + (b[5]! & 0x10 ? 10 : 0);
  }
  const f = findMp3Frame(b, start, 64 * 1024);
  if (!f) throw new AudioError("No MPEG audio frames found.");
  let end = b.length;
  if (ascii(b, b.length - 128, 3) === "TAG") end -= 128;
  // Xing/Info (VBR or LAME CBR) or VBRI header in the first frame: exact frame count.
  const side = f.mpeg1 ? (f.channels === 1 ? 17 : 32) : f.channels === 1 ? 9 : 17;
  const x = f.at + 4 + side;
  let frames: number | null = null;
  const tag = ascii(b, x, 4);
  if ((tag === "Xing" || tag === "Info") && x + 12 <= b.length) {
    const flags = dv(b).getUint32(x + 4, false);
    if (flags & 1) frames = dv(b).getUint32(x + 8, false);
  } else if (ascii(b, f.at + 36, 4) === "VBRI" && f.at + 36 + 18 <= b.length) {
    frames = dv(b).getUint32(f.at + 36 + 14, false);
  }
  const codec = `MPEG-${f.mpeg1 ? 1 : 2} layer ${["", "I", "II", "III"][f.layer]}`;
  if (frames) return { format: "mp3", codec, durationMs: Math.round(((frames * f.samples) / f.sampleRate) * 1000), sampleRate: f.sampleRate, channels: f.channels, bitrate: f.bitrate, lengthFrom: "header" };
  return { format: "mp3", codec, durationMs: Math.round(((end - f.at) * 8) / f.bitrate), sampleRate: f.sampleRate, channels: f.channels, bitrate: f.bitrate, lengthFrom: "estimate" };
}

// ------------------------------------------------------------------- Ogg
function ogg(b: Uint8Array): AudioSummary {
  const v = dv(b);
  if (b.length < 28) throw new AudioError("The Ogg file is shorter than one page.");
  const nsegs = b[26]!;
  const p = 27 + nsegs;
  let codec: string;
  let rate: number;
  let channels: number;
  let preSkip = 0;
  if (b[p] === 1 && ascii(b, p + 1, 6) === "vorbis") {
    codec = "Vorbis";
    channels = b[p + 11]!;
    rate = v.getUint32(p + 12, true);
  } else if (ascii(b, p, 8) === "OpusHead") {
    codec = "Opus";
    channels = b[p + 9]!;
    preSkip = v.getUint16(p + 10, true);
    rate = 48000; // Opus granule positions always count 48 kHz samples.
  } else if (ascii(b, p, 5) === "\x7fFLAC") {
    throw new AudioError("Ogg FLAC is not supported: use WAV, MP3 or Ogg Vorbis/Opus.");
  } else throw new AudioError("The Ogg stream is not Vorbis or Opus.");
  if (!rate || !channels) throw new AudioError("The Ogg header has a zero rate or channel count.");
  // The last page with a granule position gives the length.
  let granule: number | null = null;
  for (let o = b.length - 27; o >= 0; o--) {
    if (b[o] !== 0x4f || ascii(b, o, 4) !== "OggS") continue;
    const g = v.getBigInt64(o + 6, true);
    if (g >= 0n) {
      granule = Number(g);
      break;
    }
  }
  if (granule === null) throw new AudioError("No Ogg page with a position: the file is cut short.");
  return { format: "ogg", codec, durationMs: Math.max(0, Math.round(((granule - preSkip) / rate) * 1000)), sampleRate: codec === "Opus" ? v.getUint32(p + 12, true) || 48000 : rate, channels, bitrate: null, lengthFrom: "header" };
}

/** Check an uploaded audio file against its declared content type and measure it. */
export function inspectAudio(bytes: Uint8Array, contentType: string, limits: AudioLimits = AUDIO_LIMITS): AudioResult {
  if (bytes.byteLength > limits.maxBytes) return { ok: false, issues: [error("audio.too_large", `The file is ${kb(bytes.byteLength)}; at most ${kb(limits.maxBytes)}.`)], summary: null };
  const format = detectAudio(bytes);
  if (!format) return { ok: false, issues: [error("audio.format", "Not a WAV, MP3 or Ogg file.")], summary: null };
  const type = contentType.split(";")[0]!.trim().toLowerCase();
  if (!AUDIO_CONTENT_TYPES[format].includes(type)) return { ok: false, issues: [error("audio.type_mismatch", `The file is ${format.toUpperCase()} but was declared as ${type || "untyped"}.`)], summary: null };
  let summary: AudioSummary;
  try {
    summary = format === "wav" ? wav(bytes) : format === "mp3" ? mp3(bytes) : ogg(bytes);
  } catch (e) {
    if (e instanceof AudioError) return { ok: false, issues: [error("audio.header", e.message)], summary: null };
    throw e;
  }
  const issues: AssetIssue[] = [];
  const secs = summary.durationMs / 1000;
  if (secs <= 0.05) issues.push(error("audio.empty", "The file holds no sound."));
  else if (secs > limits.maxSeconds) issues.push(error("audio.too_long", `${Math.round(secs)} s long; at most ${limits.maxSeconds / 60} minutes.`));
  else if (secs > limits.warnSeconds) issues.push(warning("audio.long", `${Math.round(secs / 60)} minutes long: longer than any video it can go in.`));
  if (summary.lengthFrom === "estimate") issues.push(warning("audio.length_estimate", "The length is estimated from the bitrate (no VBR header); it may be off for a variable-bitrate file."));
  return { ok: !issues.some((i) => i.severity === "error"), issues, summary };
}
