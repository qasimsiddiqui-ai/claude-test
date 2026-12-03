// Every number the video shows is computed here, and checked at import time.
// Browser-safe (BigInt only), so the composition and the scripts share it.

const modpow = (b: bigint, e: bigint, m: bigint): bigint => {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
};

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));

const isPrime = (n: number) => {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
};

export const P = 61;
export const Q = 53;
export const N = P * Q;
export const PHI = (P - 1) * (Q - 1);
export const E = 17;
export const D = 2753;
export const M = 65;
export const C = Number(modpow(BigInt(M), BigInt(E), BigInt(N)));
export const DECRYPTED = Number(modpow(BigInt(C), BigInt(D), BigInt(N)));
/** Using the public exponent as if it were the private key. */
export const WRONG = Number(modpow(BigInt(C), BigInt(E), BigInt(N)));

/** 65^k mod n for k = 1..E: the LCD while locking. */
export const ENCRYPT_STEPS: number[] = Array.from({ length: E }, (_, i) => Number(modpow(BigInt(M), BigInt(i + 1), BigInt(N))));
/** C^k mod n for k = 1..E: the LCD while trying the wrong key. */
export const WRONG_STEPS: number[] = Array.from({ length: E }, (_, i) => Number(modpow(BigInt(C), BigInt(i + 1), BigInt(N))));
/** Left-to-right square-and-multiply of C^D mod n: every intermediate value. */
export const DECRYPT_STEPS: number[] = (() => {
  const out: number[] = [];
  let r = 1n;
  for (const bit of D.toString(2)) {
    r = (r * r) % BigInt(N);
    out.push(Number(r));
    if (bit === "1") {
      r = (r * BigInt(C)) % BigInt(N);
      out.push(Number(r));
    }
  }
  return out.filter((v, i) => !(i === 0 && v === 1));
})();

/** Bits of the toy modulus. */
export const TOY_BITS = N.toString(2).length;

/** Decimal digits of the largest `bits`-bit number (2^bits - 1). */
export const digitsForBits = (bits: number) => (2n ** BigInt(bits) - 1n).toString().length;

/** Decimal digits of 2^(bits/2), the brute-force (trial division up to sqrt n) count. */
export const triesDigits = (bits: number) => (2n ** BigInt(Math.round(bits / 2))).toString().length;

/** Factoring record used in the closing card: RSA-250, 829 bits, factored February 2020. */
export const RECORD_BITS = 829;
export const RECORD_DIGITS = 250;

const assert = (ok: boolean, msg: string) => {
  if (!ok) throw new Error(`RSA check failed: ${msg}`);
};

assert(isPrime(P) && isPrime(Q), "p and q prime");
assert(N === 3233, "n = 3233");
assert(PHI === 3120, "phi = 3120");
assert(gcd(BigInt(E), BigInt(PHI)) === 1n, "gcd(e, phi) = 1");
assert((E * D) % PHI === 1, "e*d = 1 mod phi");
assert(C === 2790, "65^17 mod 3233 = 2790");
assert(DECRYPTED === M, "2790^2753 mod 3233 = 65");
assert(WRONG === 1452, "2790^17 mod 3233 = 1452");
assert(ENCRYPT_STEPS[E - 1] === C, "encrypt steps end at c");
assert(DECRYPT_STEPS[DECRYPT_STEPS.length - 1] === M, "decrypt steps end at m");
assert(TOY_BITS === 12, "3233 is a 12-bit number");
assert(digitsForBits(2048) === 617 && digitsForBits(1024) === 309 && digitsForBits(512) === 155, "digit counts");
assert(digitsForBits(RECORD_BITS) === RECORD_DIGITS, "829 bits = 250 digits");
assert(triesDigits(2048) === 309, "2^1024 has 309 digits (about 1.8e308)");
assert(String.fromCharCode(M) === "A", "65 is ASCII A");
