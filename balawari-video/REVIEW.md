# Review: Balawari promo ("Who answers at 9:47 PM?")

34.25 s, 1920×1080, 30 fps. Source: balawari.com, captured 2026-11-24.

## Creative calls

- Built storyline A (a late message, answered, booked, brought back). B ("One inbox, four doors") and C ("Autopilot", kinetic type) are in `STORYLINES.md`, not built.
- Every line, label and number on screen is from the site: the hero chat (Bright Smile Dental, $120, 5:30 PM, Dr. Ayesha), the sample questions and their 2s / 1s / 3s reply times, the Customers list, the Weekend offer, "Offer sent", the H1 with its rolling channel word, "Ready to put your business on autopilot?", "Get started", "Built on official Meta APIs".
- Invented for the story, not from the site: the "9:47 PM" time stamp and the line "Who answers at 9:47 PM?". "Booked inside the chat" and "It never invents a price" follow the Booking and AI Agent product pages.
- The businesses, customers and prices are the site's own illustrative demo data, not real customer results.
- The product UI is rebuilt in HTML from the homepage at about 1.5× with the site's fonts (Bricolage Grotesque, Onest), icons and logo file. The ✅ emoji in the booking reply is drawn as a green check tile because this machine's Chrome has no emoji font.
- No pricing in the film: the plans ($39 / $99 / $249 a month) were left out to keep one idea.

## Measured, looked at, not checked

- Measured: `hyperframes check` passes (lint, runtime, layout, motion, contrast) with one warning kept, below.
- Looked at: contact sheets at 34 instants across all four scenes and both floods and the whip; one full-resolution frame of the chat.
- Not checked: playback at full speed by a person; the phone-width sheet.
- Sound: there is none. Nothing was heard or measured.

## Weakest shot

The campaign scene (18.75-26.25 s). The Customers list and the offer card sit side by side, which is close to the "panels standing in for a scene" tell. With more time: carry the customer from the chat into the list as a new first row, and have the offer fly out to each row as the bar fills.

## Warnings kept on purpose

- `film_silent`: no music source was available (HeyGen not signed in, no local model), and the skill says not to synthesise one. After `npx hyperframes auth login`, a bed and five or six effects (pops on badges and chips, one click on "Send offer") can be added.
- `text_occluded` (info): the Booking confirmed chip overlaps the chat's "Type a message" field, as it overlaps the card on the site; the rolling channel word hides its other three options by design.
