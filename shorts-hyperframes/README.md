# shorts-hyperframes

Two formats: **news explainers** (`"kind": "news"`, below) and the original **head-to-head** shorts. Head-to-head vertical shorts (1080×1920, 30 fps, silent, burned-in subtitles). Each video is defined by **one data file**, and **one command** turns it into an MP4 with HyperFrames (HTML + CSS + GSAP).

```bash
node src/make.mjs content.json                     # → out/rdr2-vs-witcher3.mp4
node src/make.mjs examples/pipeline-proof.json     # → out/pipeline-proof.mp4
node src/make.mjs content.json --snapshot 0,5,12   # stills only (build/<id>-snapshots/)
node src/make.mjs content.json --build-only        # write the HyperFrames project and stop
```

Options: `--out <file>`, `--quality draft|looks|delivery` (default `delivery`), `--workers <n>`.
The HyperFrames CLI comes from `$HF_BIN`, else `~/.local/share/hyperframes-syslibs/hf` (this machine's wrapper), else `npx hyperframes`.

## What the command does

1. `src/build.mjs` reads the data file, validates it, derives every time from the word counts, and writes a HyperFrames project to `build/<id>/`:
   - `index.html`: root with one host per scene plus three overlays;
   - `compositions/hook.html`, `r1.html … rN.html`, `verdict.html`: one scene each;
   - `compositions/scorebar.html` (running score across the rounds), `wipes.html` (a slash wipe at every scene seam), `captions.html` (every subtitle group);
   - `timing.json`: each line, word and caption group with its start and end.
2. `hyperframes lint`, then `hyperframes render`.

`build/` is generated output: edit the data file, never the generated HTML.

## The data file

| Key | What it sets |
| --- | --- |
| `id`, `title`, `output` | project folder name, page title, MP4 path |
| `format` | width, height, fps (layout is designed for 1080×1920) |
| `pace` | `wordsPerSecond` (reading speed the subtitles are timed to), `linePause`, `minLine`, `captionWordsPerGroup`, optional `lead` per scene kind |
| `theme` | `ground`, `ink`, `highlight` (subtitle highlight for neutral lines) |
| `sides.a`, `sides.b` | `name`, `short`, `lines` (the hook title, 1–2 lines), `meta`, `color`, `deep`, `text` |
| `hook` | `kicker` and `lines`; the line with `"beat": "rounds"` brings in the kicker band |
| `rounds[]` | `title`, `icon` (see `src/icons.mjs`), `winner` (`a`, `b` or absent), `lines`, optional `boards` |
| `verdict` | `lines` with beats `score`, `nod` (a side's honourable mention), `question`; `question`, `hold`, `tieLabel` |

A line is `{ "text": "...", "side": "a|b", "board": "Panel phrase", "beat": "..." }`. `text` is the script and the subtitle; `side` makes that side's panel enter when the line starts and colours its subtitle highlight; `board` is the big phrase on the panel; `beat: "point"` stamps the round's winner and updates the score bar.

Timing: a line lasts `max(minLine, words / wordsPerSecond) + linePause`; scenes are as long as their lines plus a lead-in and tail; the verdict holds `hold` seconds at the end. Captions are split into balanced groups of at most `captionWordsPerGroup` words, and each word is highlighted in turn (word times are spread by word length).

Fonts are HyperFrames' bundled League Gothic, Oswald and Inter. Icons are SVG drawn in code; there is no emoji font on this machine, so the builder refuses emoji.

## News format (`"kind": "news"`)

```bash
node src/make.mjs topics/pakistan-astronaut/video.json                  # → out/pakistan-astronaut.mp4
node src/make.mjs topics/jensen-huang-reinstated/video.json             # → out/jensen-huang-reinstated.mp4
node src/make.mjs topics/anthropic-ipo/video.json                       # → out/anthropic-ipo.mp4
node src/make.mjs topics/pakistan-astronaut/video.json --snapshot 0,5,12  # stills first
```

A topic is a folder: `topics/<id>/video.json` (the data file), `topics/<id>/assets/` (its images) and `credits.md`. Images are looked up in `assets/` next to the data file and copied into the build. Code: `src/news/build.mjs` (timing, subtitles, background, header, root), `src/news/scenes.mjs` (scene types), `src/news/art.mjs` (drawn illustrations and icons), `src/news/text.mjs` (text fitting, subtitle line breaks).

Fixed for every topic: a textured background (a starfield, optionally with a planet limb under the subtitles, or a circuit grid), a header strip (flag or logo, label, one progress tick per scene), and subtitles (Inter 700, 46 px, white with a soft shadow, centred at y 1470–1610, one per script line, at most 2 lines of about 32 characters).

| Key | What it sets |
| --- | --- |
| `kind`, `id`, `title`, `output`, `assets` | format, build folder, title, MP4 path, image folder |
| `pace` | `wordsPerSecond` (2.8), `linePause`, `minLine`, `lead`/`tail` per scene, `hold` at the end |
| `render` | encoder and capture settings passed to `hyperframes render`: `crf`, `maxBitrate` (e.g. `"2.5M"`), `workers`, `lowMemory` (false: do not let the CLI drop to 1 worker on an 8 GB machine) |
| `theme` | `bg`, `panel`, `chip`, `ink`, `muted`, `accent`, `accentDeep`, `warm`, `glow` (top light), `subtitleHighlight`, `earth` (null: no planet), `texture` (`stars` or `grid`) |
| `keepTogether` | phrases a subtitle never breaks inside (names, numbers with units) |
| `header` | `flag` and/or `logo`, `label` |
| `scenes[]` | each has `type`, `lines` (the script: one subtitle per line, 5–9 words) and the type's fields; optional `accent` (a colour for this scene and its subtitles' key word, e.g. red for a fall) |

In any text, `*word*` marks the one key word or phrase (accent colour). Anything that appears can be timed with `"line": n` (with optional `"delay"`) or `"at": seconds` into its scene. An image is `{ "src", "tag", "caption", "focus" }`; `tag` is the label shown on it (`Archive`, `Render`) so archive and generic images are never passed off as the event; `"shade": false` drops the dark gradient over it (for a light logo card). A `badge` is a flag (cropped to fill) or a logo (shown whole on a dark plate): `"badge": "nvidia-logo-white.svg"` (a file name containing `logo` counts as a logo) or `{ "src", "logo": true }`. A `backdrop` is `{ src, opacity, focus, treated }`; `treated: true` means the file already carries its colour treatment, so no blend modes or masks are used (much faster to render).

| Type | Fields |
| --- | --- |
| `headline` | `kicker`, `title` (lines), `image`, `badge` (a flag or logo) |
| `profile` | `name` (lines), `eyebrow`, `tags` [{k, v}], `image` (portrait) or `illustration`, `note`, `badge` |
| `photo` | `eyebrow`, `source`, `image`, then `cutout` + `facts` [{k, v, flag or icon}], or `cards` [{art or image, title, text}], or `facts` alone |
| `timeline` | `eyebrow`, `source`, `backdrop`, `events` [{time, title, sub, icon, highlight: {line}}] |
| `stat` | `eyebrow`, `source`, `value` (counts up), `valueSize` (max px, default 330), `label`, `sub`, then `art`, `image`, `dots` {count, cols, on, label} (a share of a whole, e.g. 80 of 100 lit) or `chart`: {points: [numbers], caption, from, to} (direction only), or with `axis` {min, max, step, prefix} a to-scale chart whose points are {v, label, value, pos: above/below, ref, line/at}; a `ref` point (e.g. an IPO price) is a dashed level line, and the line draws to each point when its script line is said |
| `quote` | `eyebrow`, `who`, `role`, `quote`, then `badge` + optional `dots` {count, cols, label}, or `image` (a portrait of the speaker) + optional `facts` [{k, v, icon}] |
| `closing` | `image`, `facts`, `question`, `questionAt`, `credits`, `orbit` (false: no orbit drawn over the image) |

Illustrations: `astronaut`, `astronaut-plain`, `microalgae`, `seeds`, `bowl`; icons: `rocket`, `dock`, `hatch`, `station`, `clock`, `flask`, `chart`, `bell`, `person`, `building`, `bubble`, `pin`, `calendar`, `search`, `capitol`, `exit`, `ticket`. A new topic needs only a new folder; a new illustration is a function in `art.mjs`.

Photos should be downscaled to the size they are shown at before they go in `assets/` (see `topics/jensen-huang-reinstated/credits.md` for the commands); colour treatments are best baked into the file with ffmpeg rather than done with CSS blend modes.

The Long March cut-out was made once from the render with
`ffmpeg -i long-march-2f-render.jpg -vf "colorkey=0x474747:0.06:0.04,crop=420:1920:330:0,format=rgba" long-march-2f-cutout.png`.
