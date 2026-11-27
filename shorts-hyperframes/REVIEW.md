# Review: rdr2-vs-witcher3

## Creative calls
- Look: a fight-night poster. Flat colour fields, condensed League Gothic, Oswald labels, halftone dots, and rubber "POINT" stamps. Red Dead 2 is oxblood red (#B3261C). The Witcher 3 is cold steel-teal (#23474B). The ground is bone (#ECE2CD) and the ink is near-black (#16120E).
- Structure: a split-poster hook (both titles on frame 0), four rounds (story, open world, combat, side quests) with a running scorecard, a 3-1 verdict, a nod to the Witcher's side quests and a "Which round did we get wrong?" comment prompt.
- Transitions: a slanted wipe (a bone sheet with the two side colours on its edges) at every scene seam. It alternates direction. Inside scenes: whip-in panels, letter-by-letter title rises, a stamp press, a colour flood for the verdict and a top-down reveal for the question.
- Script: about 96 words timed at 2.9 words a second. The round names are shown on screen, not narrated, which keeps it at 43.8 s.

## Measured
- `hyperframes check`: 0 errors. Warnings kept on purpose:
  - `outside_safe_zone`: HyperFrames' own zone ends at y 1248 and at x 780 below y 840 (TikTok's action rail). This brief asked only for clear of the top 10% and bottom 15%, so subtitles sit at y ≈ 1430–1540 and panels run to x 888.
  - `contrast_aa_failure` on the dimmed losing panel (2.7:1): deliberate.
  - `film_silent`: a silent film was asked for.
  - `timeline_track_too_dense` on captions.html: every caption group is a clip in one captions host, as the captions reference prescribes.
- ffprobe: h264, 1080×1920, yuv420p, 30/1, 1315 frames, 43.833 s.
- Frames extracted every 3 s from the MP4 and viewed.

## Weakest shot
- The question card has empty space below the tiles when the question is short. With more time, the tiles could scale to fill it.
- The seam frame of each wipe is an almost empty bone sheet for about 2 frames. It reads as a clean slate at speed but looks empty as a still.
