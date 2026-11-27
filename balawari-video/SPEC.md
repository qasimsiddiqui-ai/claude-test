# SPEC: "Who answers at 9:47 PM?"

```text
GOAL:    A small-business owner sees that Balawari replies, books and follows up for them, and
         remembers the name and "Get started".
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps
TIME:    33.75 s x 30 = 1012 frames. No music (no source signed in), so cuts follow the motion.
LOOK:    Grounds: yellow #FEF08A (logo tile colour), white #FFFFFF, grey #FAFAFA; each carries the
         site's dot grid (2 px dots, 36 px pitch, 8% ink). Ink #0A0A0A. Accent amber #B45309
         (#92400E on yellow), rationed to one word or one control per shot.
         Display: Bricolage Grotesque 700, 76-156 px, tracking -3%. Body: Onest 500/600, 30-68 px.
         Medium: the product's own UI (white cards, 36 px radius, 1.5 px #E5E7EB border, black AI
         bubbles, yellow initials avatars), rebuilt from the homepage at about 1.5x.
         Depth: one card shadow, 0 30 px 80 px -20 px at 18% ink. No grain, no vignette, no glow.
OBJECTS: chat bubbles with a channel tag (icon + name), the Bright Smile Dental chat window,
         the Booking confirmed chip, the Customers list, the Weekend offer card with its
         progress bar, the Offer sent chip, an arrow cursor (84 px), the Balawari mark.
MOTION:  enter expo.out / back.out(1.4-1.8) on pops (position and scale only); camera and floods
         power2.inOut / power3.in; exits 0.2 s blur-out. Staggers 2-3 frames per word.
SHOTS:   hook      0.00-9.00   giant bubble shrinks into a pile of 4 questions; "Who answers at
                               9:47 PM?"; reply badges 2s/1s/3s; "AI replies in seconds".
                               Hand-off: the white bubble floods the frame.
         chat      9.00-18.75  the chat window answers ($120), books (5:30 PM), chip pops.
                               Titles "It never invents a price" / "Booked inside the chat".
                               Hand-off: whip left.
         campaign  18.75-26.25 customers list fills; Weekend offer; cursor clicks Send offer; bar
                               fills; Offer sent. Hand-off: yellow flood from the chip.
         end       26.25-33.75 "Business automation for" + rolling channel word; flood to white;
                               mark fills, wordmark wipes, question, Get started, balawari.com.
BANNED:  dark void, glow/particles, purple gradients, glass cards, three cards in a row, docked
         logo, everything fading and sliding up, titles drifting after landing, click rings,
         invented product screens or numbers, emoji as icons.
QA:      0.0 (thumbnail not empty), 4.0, 7.0, 8.8 (flood), 11.5, 15.5, 18.6 (whip), 21, 24.5,
         26.1 (flood), 28.5, 32.5. Every label matches balawari.com.
```
