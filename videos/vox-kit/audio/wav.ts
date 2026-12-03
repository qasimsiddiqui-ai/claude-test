// Minimal WAV I/O for Node (16-bit PCM and 32-bit float in; float or 16-bit out).

import { readFileSync, writeFileSync } from "node:fs";

export type Pcm = { sr: number; channels: Float32Array[] };

export const readWav = (path: string): Pcm => {
  const b = readFileSync(path);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") throw new Error(`${path}: not a WAV`);
  let off = 12;
  let fmt: { format: number; ch: number; sr: number; bits: number } | null = null;
  while (off + 8 <= b.length) {
    const id = b.toString("ascii", off, off + 4);
    const size = b.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") fmt = { format: b.readUInt16LE(body), ch: b.readUInt16LE(body + 2), sr: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14) };
    if (id === "data") {
      if (!fmt) throw new Error("data before fmt");
      const bytes = fmt.bits / 8;
      const frames = Math.floor(size / (bytes * fmt.ch));
      const chans = Array.from({ length: fmt.ch }, () => new Float32Array(frames));
      const isFloat = fmt.format === 3 || (fmt.format === 0xfffe && fmt.bits === 32);
      for (let i = 0; i < frames; i++)
        for (let c = 0; c < fmt.ch; c++) {
          const p = body + (i * fmt.ch + c) * bytes;
          chans[c][i] = isFloat ? b.readFloatLE(p) : fmt.bits === 16 ? b.readInt16LE(p) / 32768 : b.readInt32LE(p) / 2147483648;
        }
      return { sr: fmt.sr, channels: chans };
    }
    off = body + size + (size % 2);
  }
  throw new Error(`${path}: no data chunk`);
};

export const writeWav = (path: string, sr: number, channels: Float32Array[], float = false) => {
  const n = channels[0].length;
  const ch = channels.length;
  const bytes = float ? 4 : 2;
  const data = Buffer.alloc(n * ch * bytes);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const v = channels[c][i];
      const p = (i * ch + c) * bytes;
      if (float) data.writeFloatLE(v, p);
      else data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), p);
    }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(float ? 3 : 1, 20);
  h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * ch * bytes, 28);
  h.writeUInt16LE(ch * bytes, 32);
  h.writeUInt16LE(bytes * 8, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
};

/** Linear-interpolation resample (fine for speech going up 24k -> 48k). */
export const resample = (x: Float32Array, from: number, to: number) => {
  if (from === to) return x;
  const n = Math.round((x.length * to) / from);
  const out = new Float32Array(n);
  const r = from / to;
  for (let i = 0; i < n; i++) {
    const p = i * r;
    const k = Math.floor(p);
    const f = p - k;
    out[i] = (x[k] ?? 0) * (1 - f) + (x[k + 1] ?? 0) * f;
  }
  return out;
};
