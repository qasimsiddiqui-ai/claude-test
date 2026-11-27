const ALPHABET = "0123456789abcdefghijkmnpqrstuvwxyz";

/** Short random id with a type prefix, e.g. vid_k3j9x2m1q8. */
export function newId(prefix: string, length = 12): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${prefix}_${out}`;
}
