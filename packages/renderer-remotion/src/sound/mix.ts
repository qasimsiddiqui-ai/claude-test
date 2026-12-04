// Mixing a video's sound at render (PLAN.md section 9). Pure and
// deterministic: float stereo in, float stereo out; the adapter decodes the
// chosen files with ffmpeg and muxes the result.
//
// - integratedLufs: loudness as ITU-R BS.1770-4 / EBU R128 measure it
//   (K-weighting, 400 ms blocks, absolute and relative gates).
// - fitMusic: a track looped or trimmed to the video's length, loops cut on
//   whole bars when the tempo is known, seams crossfaded, faded in and out,
//   starting on frame 0 so the music turns over with the video's loop.
// - placeAt: an effect copied onto every cue frame (tails wrap to the start,
//   like the generated soundtrack, so a looping video loops its sound too).
// - duckUnder: music lowered under a voice (the hook narrated styles use).
// - normalizeLoudness: a linear gain to a target integrated loudness, with a
//   soft limit on peaks above the ceiling.

export type Stereo = { left: Float32Array; right: Float32Array; sampleRate: number };

export const silence = (samples: number, sampleRate: number): Stereo => ({ left: new Float32Array(samples), right: new Float32Array(samples), sampleRate });
export const lengthOf = (s: Stereo) => s.left.length;
const dbToGain = (db: number) => Math.pow(10, db / 20);

/** Biquad coefficients [b0, b1, b2, a1, a2] (a0 = 1). */
type Biquad = [number, number, number, number, number];

/**
 * The two K-weighting filters of BS.1770 at any sample rate: the head's high
 * shelf (+4 dB above about 1.7 kHz), then the RLB high-pass (about 38 Hz).
 * Derived as libebur128 does; at 48 kHz they are the standard's coefficients.
 */
function kWeighting(fs: number): [Biquad, Biquad] {
  let K = Math.tan((Math.PI * 1681.974450955533) / fs);
  let Q = 0.7071752369554196;
  const Vh = Math.pow(10, 3.999843853973347 / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  K = Math.tan((Math.PI * 38.13547087602444) / fs);
  Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  const high: Biquad = [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  return [shelf, high];
}

function filter(x: Float32Array, c: Biquad): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = c[0] * x[i]! + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1;
    x1 = x[i]!;
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** Integrated loudness in LUFS (BS.1770-4). -Infinity for silence. */
export function integratedLufs(s: Stereo): number {
  const [shelf, high] = kWeighting(s.sampleRate);
  const chans = [s.left, s.right].map((c) => filter(filter(c, shelf), high));
  const block = Math.round(0.4 * s.sampleRate);
  const step = Math.round(0.1 * s.sampleRate);
  const n = chans[0]!.length;
  const z: number[] = [];
  if (n < block) {
    // Shorter than one block: measure it whole.
    let sum = 0;
    for (const c of chans) for (let i = 0; i < n; i++) sum += c[i]! * c[i]!;
    return n ? -0.691 + 10 * Math.log10(sum / n || 1e-20) : -Infinity;
  }
  for (let start = 0; start + block <= n; start += step) {
    let sum = 0;
    for (const c of chans) {
      let ms = 0;
      for (let i = start; i < start + block; i++) ms += c[i]! * c[i]!;
      sum += ms / block;
    }
    z.push(sum);
  }
  const loud = (v: number) => -0.691 + 10 * Math.log10(v);
  const abs = z.filter((v) => v > 0 && loud(v) > -70);
  if (!abs.length) return -Infinity;
  const rel = loud(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const gated = abs.filter((v) => loud(v) > rel);
  return loud(gated.reduce((a, b) => a + b, 0) / gated.length);
}

export function peakOf(s: Stereo): number {
  let p = 0;
  for (let i = 0; i < s.left.length; i++) p = Math.max(p, Math.abs(s.left[i]!), Math.abs(s.right[i]!));
  return p;
}

export function scaled(s: Stereo, gain: number): Stereo {
  return { sampleRate: s.sampleRate, left: s.left.map((v) => v * gain), right: s.right.map((v) => v * gain) };
}

/** Sum stems (all at one sample rate) into `samples` samples. */
export function mixStems(samples: number, sampleRate: number, stems: Stereo[]): Stereo {
  const out = silence(samples, sampleRate);
  for (const st of stems) {
    if (st.sampleRate !== sampleRate) throw new Error(`A stem is at ${st.sampleRate} Hz, the mix at ${sampleRate} Hz.`);
    const n = Math.min(samples, st.left.length);
    for (let i = 0; i < n; i++) {
      out.left[i]! += st.left[i]!;
      out.right[i]! += st.right[i]!;
    }
  }
  return out;
}

export type FitOptions = {
  /** Beats per minute, when known: loops are cut on whole bars of 4 beats. */
  tempo?: number | null;
  /** Seconds of fade at the start and the end (default 0.15 and 1.2). */
  fadeIn?: number;
  fadeOut?: number;
  /** Seconds each loop seam crossfades (default 0.08). */
  crossfade?: number;
};

/**
 * A music track fitted to `samples`: trimmed when it is longer, looped when it
 * is shorter (the loop cut on a whole bar when the tempo is known, seams
 * crossfaded with equal power), then faded in and out. It starts on sample 0,
 * so the music begins where the video begins and turns over where it loops.
 */
export function fitMusic(track: Stereo, samples: number, opts: FitOptions = {}): Stereo {
  const sr = track.sampleRate;
  const out = silence(samples, sr);
  const n = track.left.length;
  if (n === 0 || samples === 0) return out;
  let loopLen = n;
  if (opts.tempo && opts.tempo > 0) {
    const bar = Math.round(((60 / opts.tempo) * 4) * sr);
    if (bar > 0 && n >= bar) loopLen = Math.floor(n / bar) * bar;
  }
  const xf = Math.min(Math.round((opts.crossfade ?? 0.08) * sr), Math.floor(loopLen / 4));
  if (samples <= n) {
    out.left.set(track.left.subarray(0, samples));
    out.right.set(track.right.subarray(0, samples));
  } else {
    // Copies every loopLen samples; each copy after the first fades in over xf while the previous copy's tail (past loopLen) fades out.
    for (let start = 0, k = 0; start < samples; start += loopLen, k++) {
      const len = Math.min(n, samples - start, loopLen + xf);
      for (let i = 0; i < len; i++) {
        let g = 1;
        if (k > 0 && i < xf) g = Math.sin(((i + 0.5) / xf) * (Math.PI / 2));
        if (i >= loopLen) g = Math.cos(((i - loopLen + 0.5) / xf) * (Math.PI / 2));
        out.left[start + i]! += track.left[i]! * g;
        out.right[start + i]! += track.right[i]! * g;
      }
    }
  }
  const fi = Math.min(samples, Math.round((opts.fadeIn ?? 0.15) * sr));
  const fo = Math.min(samples, Math.round((opts.fadeOut ?? 1.2) * sr));
  for (let i = 0; i < fi; i++) {
    const g = i / fi;
    out.left[i]! *= g;
    out.right[i]! *= g;
  }
  for (let i = 0; i < fo; i++) {
    const g = i / fo;
    out.left[samples - 1 - i]! *= g;
    out.right[samples - 1 - i]! *= g;
  }
  return out;
}

/** An effect added at each frame (seconds = frame / fps) into a buffer of `samples`; tails wrap to the start (the loop). */
export function placeAt(effect: Stereo, frames: number[], fps: number, samples: number): Stereo {
  const out = silence(samples, effect.sampleRate);
  if (!samples) return out;
  for (const f of frames) {
    const at = Math.round((f / fps) * effect.sampleRate);
    for (let i = 0; i < effect.left.length; i++) {
      const j = (((at + i) % samples) + samples) % samples;
      out.left[j]! += effect.left[i]!;
      out.right[j]! += effect.right[i]!;
    }
  }
  return out;
}

export type DuckOptions = {
  /** How far the music drops under the voice, in dB (default -12). */
  depthDb?: number;
  /** Voice louder than this (dBFS, 20 ms RMS) counts as speaking (default -40). */
  thresholdDb?: number;
  /** Seconds to duck and to recover (default 0.08 and 0.4). */
  attack?: number;
  release?: number;
};

/** Music lowered wherever the voice speaks: the narrated styles' bed (Paper, milestone 4). */
export function duckUnder(music: Stereo, voice: Stereo, opts: DuckOptions = {}): Stereo {
  const sr = music.sampleRate;
  const n = music.left.length;
  const win = Math.max(1, Math.round(0.02 * sr));
  const low = dbToGain(opts.depthDb ?? -12);
  const thr = dbToGain(opts.thresholdDb ?? -40);
  const att = Math.exp(-1 / ((opts.attack ?? 0.08) * sr));
  const rel = Math.exp(-1 / ((opts.release ?? 0.4) * sr));
  const out = silence(n, sr);
  let g = 1;
  for (let w0 = 0; w0 < n; w0 += win) {
    let ms = 0;
    const w1 = Math.min(n, w0 + win);
    for (let i = w0; i < w1; i++) {
      const v = i < voice.left.length ? (voice.left[i]! + voice.right[i]!) / 2 : 0;
      ms += v * v;
    }
    const target = Math.sqrt(ms / (w1 - w0)) > thr ? low : 1;
    for (let i = w0; i < w1; i++) {
      const k = target < g ? att : rel;
      g = target + (g - target) * k;
      out.left[i] = music.left[i]! * g;
      out.right[i] = music.right[i]! * g;
    }
  }
  return out;
}

/** The mix at `lufs` integrated loudness; peaks over `ceilingDb` are softly limited. Returns the gain applied too. */
export function normalizeLoudness(s: Stereo, lufs: number, ceilingDb = -1.5): { out: Stereo; gain: number; measured: number } {
  const measured = integratedLufs(s);
  if (!Number.isFinite(measured)) return { out: s, gain: 1, measured };
  const gain = dbToGain(lufs - measured);
  const ceiling = dbToGain(ceilingDb);
  const knee = ceiling * 0.8;
  const limit = (v: number) => {
    const a = Math.abs(v);
    if (a <= knee) return v;
    // Smoothly approaches the ceiling above the knee.
    const over = (a - knee) / (ceiling - knee);
    return Math.sign(v) * (knee + (ceiling - knee) * Math.tanh(over));
  };
  return { out: { sampleRate: s.sampleRate, left: s.left.map((v) => limit(v * gain)), right: s.right.map((v) => limit(v * gain)) }, gain, measured };
}
