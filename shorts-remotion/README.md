# shorts-remotion

Head-to-head vertical shorts (1080x1920, 30 fps, H.264, silent, burned-in
subtitles) rendered with Remotion. One JSON file defines one video.

## Render

```bash
npm install                                   # once
./render.sh content/rdr2-vs-witcher3.json     # -> out/rdr2-vs-witcher3.mp4
./render.sh content/pipeline-proof.json       # -> out/pipeline-proof.mp4
./render.sh content/x.json out/custom.mp4     # explicit output path
./render.sh content/x.json --stills 0,90,300  # PNG stills -> out/stills/x/
npx tsx scripts/timeline.ts content/x.json    # print derived timings + length
```

`render.sh` sets `LD_LIBRARY_PATH` to `~/.local/share/hyperframes-syslibs/...`
(override with `SYSLIBS=`) because headless Chrome on this machine lacks
libatk and friends. `CONCURRENCY=` changes render threads (default 4).

## Making a new video

Copy a file in `content/` and edit it. Nothing else changes.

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

## Layout rules baked in

Text stays below y=200 (top ~10%) and subtitles sit on y=1590 (above the
bottom ~17%). Motion graphics stay above y=1250 so they never collide with
subtitles.
