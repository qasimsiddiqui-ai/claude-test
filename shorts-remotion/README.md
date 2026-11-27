# shorts-remotion

Vertical shorts (1080x1920, 30 fps, H.264, silent, burned-in subtitles)
rendered with Remotion. One JSON file (plus its images in `public/`) defines
one video. Two formats:

- **news explainer** (`"format": "news"`), e.g. `content/pakistan-astronaut.json`,
  `content/jensen-huang-reinstated.json`, `content/anthropic-ipo.json`
- **versus rounds** (no `format` key), e.g. `content/rdr2-vs-witcher3.json`

## Render

```bash
npm install                                   # once
./render.sh content/pakistan-astronaut.json   # -> out/pakistan-astronaut.mp4
./render.sh content/rdr2-vs-witcher3.json     # -> out/rdr2-vs-witcher3.mp4
./render.sh content/pipeline-proof.json       # -> out/pipeline-proof.mp4
./render.sh content/x.json out/custom.mp4     # explicit output path
./render.sh content/x.json --stills 0,90,300  # PNG stills -> out/stills/x/
npx tsx scripts/timeline.ts content/x.json    # timings, length, subtitle checks
```

`CRF=` overrides render quality; otherwise `meta.crf` in the content file, else 18.

`render.sh` sets `LD_LIBRARY_PATH` to `~/.local/share/hyperframes-syslibs/...`
(override with `SYSLIBS=`) because headless Chrome on this machine lacks
libatk and friends. `CONCURRENCY=` changes render threads (default 4).

## Making a news video

1. Put the images in `public/<topic>/` (photos as JPG, logos and flags as SVG
   or PNG, cut-outs as PNG with transparency) and a `CREDITS.md` beside them.
2. Copy `content/pakistan-astronaut.json` to `content/<topic>.json` and edit it.
   Image paths are relative to `public/`.
3. `npx tsx scripts/timeline.ts content/<topic>.json` until it reports no
   subtitle problems, then `./render.sh content/<topic>.json --stills ...`,
   then the full render.

`meta`: timing (`wordsPerSecond`, `minLineSeconds`, `linePauseSeconds`,
`endHoldSeconds`), `topicTag` / `topicFlag` / `topicLogo` / `dateline` for the
top bar, `theme` colours (`bg`, `deep`, `accent`, `accent2`, `light`) and
`theme.backdrop` (`stars`, the default, or `circuit` for tech and business),
optional `crf`.

Flags and logos: `flag` fields crop to a 3:2 frame; `logo` fields (`topicLogo`,
and `logo` on `headline`, `profile`, `quote`) show the file whole at its own
aspect ratio, no crop, no recolour. Use the white version of a logo on dark.

Every scene has `lines` (the script; one subtitle each) and optional `kicker`,
`background` (image), `illustration` (`astronaut`, `orbit`, `earth`, `stars`).
In a line, `*word*` colours one key word, a non-breaking space (U+00A0) keeps
a name or number on one subtitle line, `\n` forces the break.
An image is `{ src, label?, treatment?: natural|duotone|cutout, focus?, zoom?, blur? }`;
`label` is shown on screen ("Archive: ...", "Render: ..."); `blur` (px) turns a
photo into texture when its detail must not be read (old ticker numbers, adverts).

Scene types (see `src/types.ts` for every field):

- `headline`: stacked `title` over the background, optional `flag`.
- `profile`: `name`, `role`, `image` (portrait or logo; omit to draw the
  astronaut figure), `facts` chips, `note`.
- `photo`: photo card `image` with caption, `title`, `source`, icon `items`.
- `stat`: big `value` (`countUp` animates it), `tone` (`accent`, or `accent2`
  e.g. for a fall), `label`, `source`, `icon`, and
  one of `people` (chips with flags), `tags`, `chart` (`points`, `labels`), or
  `dots` (`count`, `lit`, `cols`, `label`: a share-of-whole grid, e.g. 80 of 100).
  The subtitle key word takes the scene's `tone`. Avoid `countUp` for reported
  figures: a paused frame would show a number that was never reported.
- `chart`: a price chart. `title`, `prefix` ("$"), optional dashed `reference`
  line (`label`, `value`, `text`, `note`), labelled `points` (`label`, `value`,
  `text`, `note`) drawn in order at even spacing, `caption`. A readout above it
  shows the latest point; point i arrives on the line with `"cue": "item<i>"`,
  else 1 s after the previous one.
- `timeline`: `title`, `subtitle`, dated `items`, optional side `image`.
- `quote`: `quote`, `who`, `whoRole`, `flag`, optional `dots` grid.
- `closing`: `question`, `facts`, `credits` (required).

Beats inside a scene follow the lines; a line with `"cue": "item2"` brings in
the second item of a `photo` or `timeline` scene on that line.

Layout: top tag row at y=200, graphics between y=290 and y=1440, subtitles
centred on y=1540 (46 px Inter 700, at most 2 lines of 32 characters), nothing
else in that band.

## Making a versus video

Copy a versus file in `content/` and edit it. Nothing else changes.

- `meta`: size, fps, reading pace (`wordsPerSecond`), minimum line time,
  pause between lines, end hold, background and subtitle highlight colours.
- `sides.a` / `sides.b`: name, short name, scoreboard tag, studio/year
  (optional), `font` (`display` `slab` `serif` `sans` `mono`), `motif`
  (`sunMesa` `moonPines` `waves` `grid`), and `colors` (primary, secondary, deep).
- `scenes`: any order of `hook`, `intro`, `round`, `verdict`, `cta`.
  Every scene has `lines`: the script. Each line is one subtitle page and lasts
  as long as it takes to read at `wordsPerSecond` (a 4-digit year counts as two
  words). Scene length and total length are derived from that.
  - `round`: `title`, `icon` (`book` `compass` `swords` `scroll` `crown` `bolt`
    `ruler` `eye` `star`), `winner` (`a`/`b`), `a.detail`, `b.detail`.
    Beats: header on line 1, cards on line 2, point awarded on the last line.
  - `verdict`: `winner`, `headline`, optional `tiebreaker {title, items[]}`.
  - A line can be `{ "text": "...", "cue": "compare" }` to move a visual beat
    to that line (cues: `kicker`, `a`, `b`, `compare`, `winner`, `score`,
    `tiebreaker`, `items`).
  - Use a non-breaking space (` `) to keep a name on one subtitle line.

The scoreboard, final score, and CTA recap are computed from round winners.

## Versus layout rules

Text stays below y=200 (top ~10%) and subtitles sit on y=1590 (above the
bottom ~17%). Motion graphics stay above y=1250 so they never collide with
subtitles.
