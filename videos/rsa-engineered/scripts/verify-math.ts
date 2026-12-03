// Prints every number the video shows; importing ../src/rsa runs its assertions.
import * as rsa from "../src/rsa";
import { CARDS, LABELS, KEY_STEPS, keyLabel, digitsForBits } from "../src/timeline";

console.log("p q n phi e d m c:", rsa.P, rsa.Q, rsa.N, rsa.PHI, rsa.E, rsa.D, rsa.M, rsa.C);
console.log("decrypt:", rsa.DECRYPTED, "wrong key:", rsa.WRONG);
console.log("encrypt steps:", rsa.ENCRYPT_STEPS.join(" "));
console.log("decrypt steps:", rsa.DECRYPT_STEPS.join(" "));
console.log("wrong steps:", rsa.WRONG_STEPS.join(" "));
console.log("HUD:", KEY_STEPS.map((s) => `${keyLabel(s.bits)}=${digitsForBits(s.bits)}d/tries 2^${Math.round(s.bits / 2)} (${rsa.triesDigits(s.bits)}d)`).join(", "));
for (const c of CARDS) console.log("card", c.t0, c.title, "|", c.ribbons.map((r) => r.text).join(" / "));
for (const l of LABELS) console.log("label", l.t0, l.text);
console.log("all checks passed");
