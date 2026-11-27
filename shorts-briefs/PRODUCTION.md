# Production rules for the news shorts

These rules apply to every video in this folder. The topic's own `brief.md` gives the facts and the image pack.

The owner reviewed the first two test videos (Red Dead 2 vs Witcher 3) and had three complaints. Fixing them is the point of this round:

1. **Bland.** Neither video used any image, logo or illustration of its subject.
2. **Subtitles too big and not good-looking.**
3. (Reviewer's note) Both left a third or more of the frame empty for long stretches.

## Format

- 1080×1920, 30 fps, 30–45 seconds, H.264 MP4, silent (no voiceover, no music).
- A news explainer, not a "versus" video: hook in the first 2 seconds, then the story in short beats (who, what happened, the key numbers, why it matters), then a closing line with a question that invites comments.
- Write the script yourself with the content skills, from the facts in the topic brief.

## Imagery (required)

- Use the images in the topic's `assets/` folder: photos, logos and flags. Every video must show its subject, not only type and shapes.
- Treat images as designed elements: cropped photo cards, cut-out frames, colour or duotone treatment that matches the palette, slow push-ins, masks and reveals. Do not just drop a full photo on screen.
- Add SVG illustration and icons drawn in code where there is no photo (for example a rocket, an orbit path, a stock chart line, a timeline).
- Fill the frame. No scene should leave a large empty band; the area between the main graphics and the subtitles must carry something (image, illustration, data, texture).
- Honest use of images:
  - An archive or generic image must not be presented as the event itself. Label it where it could be mistaken (for example "Archive: Long March 2F").
  - Never show one person as if they were someone else. If the brief says there is no photo of a person, do not use any photo for them.
  - Do not edit a photo to change what it shows about a person (no face edits, no composites that fake a scene).
- Extra images are allowed but not needed. If you add any, they must be public domain, CC0, CC BY or CC BY-SA, and you must add them to the credits. `commons.wikimedia.org` is unreachable from this network; the `en.wikipedia.org` API and `upload.wikimedia.org` work. Do not use news agency photos, screenshots of broadcasts, or images from social media.
- Credits: the last scene must carry a small credit line naming the authors of the CC-licensed images used (see the topic's `credits.md`), for example "Images: A. Author, B. Author / Wikimedia Commons, CC BY-SA 4.0".

## Subtitles (changed)

The earlier subtitles were 64–70 px, heavy, boxed, and in one video flashed 2–4 words at a time. Replace that style:

- Size 44–48 px at 1080 px width, sans-serif (Inter or similar), weight 600–700, white.
- No heavy box or pill. Use a soft shadow or thin dark outline so the text reads over any background; a very light translucent backing is acceptable only where an image sits behind the text.
- Whole phrases: 5–9 words per subtitle, at most 2 lines, at most about 32 characters per line. Break at natural phrase ends, never inside a name or a number.
- No per-word highlight boxes. At most, colour one key word or number per subtitle.
- Fixed position for the whole video: centred, with the text block sitting around y = 1480–1600 (inside the bottom safe margin, which ends at about y = 1630). Nothing else may occupy that band.
- Timing as if narrated: about 2.8 words per second, at least 1.2 seconds on screen. Consecutive subtitles must never be visible together, even for one frame.
- Subtitles carry the full script.

## Facts

- Use only the facts in the topic brief, worded so they stay true. Attribute reported claims the way the brief does ("CNBC reported", "according to SUPARCO").
- Do not add facts from memory. If you want one that is not in the brief, verify it with a web search first and list it in your report with its source.
- No emoji (this machine has no emoji font).
- Real people: neutral, factual tone. No mockery, no invented quotes, no speculation beyond what the brief attributes to sources.
- Do not present the video as coming from a news organisation: no outlet logos, no "breaking news" branding copied from a broadcaster.

## Pipeline

- The video must be defined by one data file plus its image files, and rendered by one command. Extend the existing template so that the next news topic needs only a new data file and images, not code changes.
- In your report, say exactly what code you changed for this video and what a further topic would need.

## Checks before you report

- `ffprobe`: resolution, frame rate, duration.
- Extract a frame every 3 seconds and look at each: no clipped or overlapping text, no empty-box glyphs, subtitles in their band and never doubled, images loaded (no broken or blank image frames), no large empty areas.
- Keep full renders few: preview with stills first.

## Report back

- Paths: final MP4, data file, project folder.
- Render command, wall-clock time of the final render, number of full renders.
- The final script.
- Which images you used, and any you added (with licence and source).
- Code changed for this video, and what the next topic would need.
- Problems, workarounds, anything in these rules you did not meet, and anything you did not verify.
