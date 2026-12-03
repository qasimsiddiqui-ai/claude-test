# RSA: storyboard

42.0 s, 1080x1920, 30 fps, one continuous camera, seamless loop (camera path is periodic; the end card pops back in at 41.0 s and frame 0 is that card settled).

**Machine.** "The RSA lock": a chunky safety-yellow padlock with a chrome shackle, a gunmetal bumper stamped RSA, a mint LCD, a combination dial (the mod-3233 clock) and a keyhole. In the workshop it locks a hasp on a gold riveted rail, warm radial rings behind, the FOLLOW sign below on the rail.

**HUD.** Speed-tag pill = key size. Screw gauge lit = floor(log2(bits)) + 1. Right plate "N DIGITS" + LCD = digits of the largest n of that size, floor(bits*log10 2)+1 (2048 → 617, 1024 → 309, 512 → 155, 12 → 4; matches RSA-2048 / RSA-1024 / RSA-155). Diving in shrinks the key ("TOO BIG TO SEE"); chapter ④ grows it back with red "x2 BITS!" flashes.

All numbers are computed and asserted in `src/rsa.ts` (`npm`-free check: `npx tsx videos/rsa-engineered/scripts/verify-math.ts`).

| Time (s) | HUD | Card / ribbon | Labels | Camera and action |
|---|---|---|---|---|
| 0.0–2.0 | 2048-BIT / 617 | HOW DOES **RSA** WORK? · red ribbon 2048-BIT KEY: 617 DIGITS | — | Wide 3/4 hero: lock on the gold rail's hasp, rings, sparks, FOLLOW sign bottom right. LCD scrolls a giant number. |
| 2.0–4.1 | 1024 → 512 → … → 16 → TOY 12-BIT (every 0.3 s) / 309 … 4 | TOO BIG TO SEE (clears 3.7) | — | Push in on dial and LCD. Workshop dithers away to navy void 3.2–3.8. |
| 4.3 | ring wipe | | | |
| 4.4–11.0 | TOY 12-BIT / 4 | ① WHY PRIMES? · 8.4 61 × 53 = 3233 · 9.7 SHARE 3233, HIDE 61 & 53 | P = 61, Q = 53, MEET AGAIN AFTER 3233 | Dial lifts away; a 61-tooth and a 53-tooth gear slide out of the lock and mesh, marked gold teeth touching. 6.0–8.0 they spin; the LCD counts teeth 0 → 3233 and the marked teeth meet again exactly then (lcm = product for primes). Slow orbit. |
| 11.0 | ring wipe | | | |
| 11.2–17.4 | TOY 12-BIT | ② WHO CAN LOCK IT? · 14.9 65^17 MOD 3233 = 2790 · 16.1 ANYONE CAN SNAP IT SHUT | E = 17, M = 65 = 'A', WRAPS AT 3233 | Pull back to the whole lock; shackle swings open (the public lock). Envelope "65" drops into the top slot; LCD steps through 65^k mod 3233, k = 1…17, dial whirls like a clock; lands 2790; shackle snaps shut. |
| 17.4 | ring wipe | | | |
| 17.6–23.4 | TOY 12-BIT | ③ WHO CAN OPEN IT? · 20.8 2790^2753 MOD 3233 = 65 · 22.0 D IS BUILT FROM 61 & 53 | D = 2753, M = 65 | Orbit right to the keyhole. Red private key slides in and turns; LCD runs the 17 square-and-multiply steps of 2790^2753 → 65; shackle pops open; envelope rises out. |
| 23.4–26.6 | TOY 12-BIT | WRONG KEY? · 25.4 1452, NOT 65: STAYS LOCKED | E = 17, 2790^17 MOD 3233 | Shackle relocks (LCD 2790). Blue public key goes in, turns; LCD steps 2790^k → 1452, flashes red; shackle rattles but holds. |
| 26.6 | ring wipe | | | |
| 26.8–34.4 | 16-BIT at 28.0, then x2 BITS! every 0.6 s to 2048 at 32.2 | ④ WHY IS IT SAFE? · 28.8 EASY ONE WAY, HOPELESS BACK | plaques MULTIPLY: 1 STEP and FACTOR: brute-force tries ≈ 2^(bits/2) (2^8 … 2^1024 ≈ 10^308) | Lock slides back and dithers out. Right: gears snap 61 × 53 at once. Left: a drum counter that gains a wheel per digit of 2^(bits/2) and runs off frame; camera pans left along it. |
| 34.4–36.4 | 2048-BIT | ALL TOGETHER · 35.9 REAL KEY stamp | — | Counter collapses, gears slide home, lock returns, workshop dithers back in, pull back. |
| 36.4–39.4 | 2048-BIT | RECORD: 829 BITS · red ribbon RSA-2048: STILL UNFACTORED | — | Truck down and right onto the FOLLOW sign. (RSA-250, 829 bits, factored Feb 2020.) |
| 39.4–42.0 | 2048-BIT | 41.0 opening card + ribbon pop back | — | Glide back to the frame-0 pose. |

**Chapter openers** (4.3, 11.0, 17.4, 26.6): red HUD flash "×2 ZOOM!", gold ×2 sprite, gold ring wipe, power-up sound. Key doublings in ④ flash "×2 BITS!".

**X-ray.** 3.3–3.9 the lock shell (body, bumper, cap, side accents) turns to a pale-cream silhouette line with sparse dither fill; latch bolts, spring, axles and the two prime gears show through. Solid again 10.6–11.2.

**Chapter ④ machine.** Gears scaled to 0.7 on top with the MULTIPLY plaque under them; below, a big FACTOR odometer (wheel per digit of 2^(bits/2), at least 8 wheels, unused ones read 0) that fills the frame width and runs off the left edge; FACTOR plaque under it. Camera stays tight (about 7 units).

**Glow.** Post pass adds a dithered mint halo around LCD pixels; UI sparkles and the HUD LCD get dithered halos.

**Audio** (generated in `scripts/audio.ts`, 120 BPM, 21 bars = 42 s so it loops): square-wave bass and arpeggio, noise hats, kick; drone that drops 2 semitones per key halving and rises per x2; blips on card/label pops, whoosh on ring wipes, power-up on x2 BITS!, ticks on LCD steps, clunk on shackle, ratchet on key turn, buzzer on wrong key, slam on the stamp.
