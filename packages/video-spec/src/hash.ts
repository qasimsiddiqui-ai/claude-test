// SHA-256 hashes for staleness checks: every generated file records the hash of
// the input it was made from. Uses crypto.subtle (Workers, browsers, Node >= 20).

import type { Voice } from "./types";
import { plainText } from "./text";

/** JSON with object keys sorted at every level; undefined values dropped (as JSON.stringify does). */
export const stableStringify = (value: unknown): string => {
  const norm = (v: unknown): unknown => {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : norm(x)));
    if (typeof (v as { toJSON?: unknown }).toJSON === "function") return norm((v as { toJSON: () => unknown }).toJSON());
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined && typeof x !== "function") out[k] = norm(x);
    }
    return out;
  };
  return JSON.stringify(norm(value)) ?? "null";
};

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export const sha256Hex = async (text: string): Promise<string> =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

/** SHA-256 (hex) of the value's stable JSON. Key order does not matter. */
export const hashJson = (value: unknown): Promise<string> => sha256Hex(stableStringify(value));

/**
 * Hash of what a line's audio clip depends on: the spoken text (markup removed,
 * so recolouring a word does not invalidate the clip) and the voice.
 */
export const lineInputHash = (text: string, voice: Voice): Promise<string> =>
  hashJson({ text: plainText(text), voice: { provider: voice.provider, voiceId: voice.voiceId, settings: voice.settings ?? {} } });
