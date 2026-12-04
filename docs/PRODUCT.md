# Shorts Studio: what it is

Agreed with the owner on 2026-12-04. `PLAN.md` holds the technical build plan; this file holds what the product is and why. Words in **bold** are defined in `docs/GLOSSARY.md`, and the decisions behind them are in `docs/adr/`.

## In one paragraph

Shorts Studio is where every **video**'s state and context live. It holds the **styles**, the **steps** each video goes through, and everything each step produced, with a note on how and why. The studio does not think or render. Claude does the thinking: research, scripts, visuals. It connects from claude.ai, Claude Code or any MCP client, and works through the studio's tools. A **worker** on any machine makes the voice and renders. You ask for a video in a style, Claude takes it through the steps, you approve it at two **stops**, and an MP4 comes out that looks like every other video in that style.

## Who it is for

The owner and a few teammates, in one **workspace**. Separate workspaces already exist in the code and stay. Opening the studio to clients is not planned work.

## Styles

A **style** is the reusable visual and audio language of a video, defined once and used by many videos. It is code, and it contains:

- a **style guide**: look, pacing, camera, script formula;
- **blocks**: the scene types it can draw, each with the fields it takes;
- visual settings: palette, fonts, frame rate, and a length range for each **size**;
- sound: a default narrator voice and speed (or no narration), default music and sound-effect tags, and a **sound recipe** the worker generates from when nothing in the Library fits;
- **camera moves**: the named moves a scene can use (push in, orbit, dive, pan…);
- a **parts kit**, where the style draws objects: the parts Claude can assemble objects from;
- checks every video in the style must pass;
- an example that renders.

The first two styles are **Pixel Machine** (pixel-art, cel-shaded exploded machines, chiptune, no narration; first seen in the RSA video) and **Paper** (narrated investigative explainer: paper backgrounds, line art, highlighted headline cards, charts; first seen in the Gates and gold videos).

### What a style fixes and what a video decides

| The style fixes | Each video decides |
|---|---|
| Look, palette, fonts, rendering treatment | Its size: 9:16, 16:9 or 1:1. Every style supports all three |
| Motion feel | Which blocks, in what order, for how long |
| The set of blocks, camera moves and parts | What is in them: text, numbers, objects, data |
| Default voice, music tags and sound recipe | The camera path of each scene, from the style's camera moves, tuned with start and end positions and timing |
| Checks | Its **voice**, music and sound effects (see "Sound" below) |

So two videos in Pixel Machine look like the same channel, while one dives into a padlock in a 9:16 short and the other orbits an engine in a 16:9 YouTube video.

### How a style is made, changed and published

- Making a style, or adding a block, camera move or kind of part to one, is a code change made in Claude Code and approved by the owner. Making videos in an existing style needs no code and works from any MCP client.
- A new style is a **draft** until its **pilot** videos are made in it and the owner watches and approves them. It is then **published**: available to every workspace that has it switched on.
- Each video is pinned to the style version it was made with, so it always re-renders the same way. Adding a block does not change old videos. A change of look is a new version; old videos move to it only when someone upgrades them.

### The Styles page

A read-only page in the dashboard. For each style it shows:

- name, version, draft or published, and a preview video;
- sizes and length ranges;
- the style guide;
- every block, with a sample still and its fields;
- camera moves, default voice and sound;
- its slice of the **Library**: assets promoted from its videos, and the sounds it uses;
- every video made in it.

It also has a switch per workspace, and a "make a video in this style" button that creates a video in Idea with the style set.

## Assets: how a video gets its own visuals

Within its style, a video often needs things nobody drew before: the RSA padlock, a map of one country, a diagram. Claude makes them in whatever client it runs in, including claude.ai on the web:

1. It reads the style through `get_style`: guide, palette, parts kit, camera moves, asset rules, example assets.
2. It designs the **asset** and uploads it with `upload_asset`. An asset is description, never code:
   - an SVG illustration, with scripts, external links and embedded pages removed on upload;
   - a 3D model (glTF/GLB);
   - a parts-kit object: JSON assembled from the style's parts;
   - a raster image, with licence and author;
   - a data table for a chart.
   - an audio file or a sound recipe (data the worker turns into music or effects), when the video needs its own sound.
3. It checks the asset with `preview_asset`, which renders it alone in the style as a still, and fixes what looks wrong.

The style makes every asset look on-style at render time: for 3D it replaces materials with its own shading and outlines and maps colours to its palette; for SVG it normalises strokes and colours. Checks warn about what restyling can't fix: too many polygons, text baked into an image, odd proportions, file size.

A good asset can be promoted to the Library, tagged with its style, so later videos in that style reuse it without anyone redrawing it.

## Library

A page in the sidebar, one per workspace, with two tabs:

| Tab | Holds | Usable by |
|---|---|---|
| Sounds | Music tracks and sound effects the owner uploads, each with its kind, mood tags, tempo (music), length, and optionally a licence and source | Any style |
| Assets | Objects, SVGs, models and images promoted from videos | The style they are tagged with |

A licence is optional for sounds: the owner uploading one means they have the rights to use it.

## Sound

- The style gives a default voice, default music and effect tags, and a sound recipe. A style with no narration skips the Voice step.
- At the Script step Claude recommends the video's voice (any voice installed on the worker) and its music and effects. For each, it writes a one-line reason in the step note. It picks from the Library, or makes new music for the video when that serves it better, as an audio file or a sound recipe, never as code. It is never forced to reuse a track.
- The owner confirms or changes these at the Script stop. Changing the voice later marks the video's voice clips out of date.
- Music and effects are mixed at Render. When nothing was chosen, the worker generates them from the style's recipe.
- Narration is English only for now. Each video records its language so others can be added later.

## Steps

| # | Step | Produces |
|---|---|---|
| 1 | Idea | Topic, angle, style, size |
| 2 | Research | Facts with sources, fact-checked |
| 3 | Script | Narration lines, a scene plan built from the style's blocks, and the recommended voice, music and effects; flags any block the style is missing. **Stop: an owner or admin approves.** |
| 4 | Assets | The images, objects, SVGs and data the scenes need; skipped when there are none |
| 5 | Voice | One clip per line, with word timings so visuals can land on a spoken word; skipped when the style has no narration |
| 6 | Preview | Key stills and a low-resolution draft. **Stop: an owner or admin approves.** |
| 7 | Render | The final MP4, with music and effects mixed in |
| 8 | Final | MP4, caption, hashtags and thumbnail, ready to download |

- A video moves on when the checks of the step it leaves pass. At the two stops it also needs approval from an owner or admin, given in the web app. Claude can ask for approval and see the answer, but can never approve.
- Anyone can send a video back to an earlier step at any time. Editing something upstream never deletes anything; it only marks what depends on it as out of date.
- Every step saves its output and a **step note**: sources used, decisions taken, what was deliberately left out, who did it and with which model, and notes for the next step. Whoever does the next step, a different Claude session or a later automatic runner, gets that history.
- The studio stops at Final. Posting to YouTube, Instagram or TikTok is out of scope for now.

## Who does what

- **The studio** (web app on Cloudflare, with an MCP endpoint) holds state, files and context, runs the checks, and queues work. It never renders and never calls an AI model itself.
- **Claude**, in any MCP client, drives a video through its steps: it reads the video and its step notes, does the step, saves the output and note, and moves the video on. A studio-run automatic runner may later follow the same steps; nothing in the design should assume a person is in the chat.
- **The worker** makes voice and renders. It can run on any machine: today this development machine (no GPU, one heavy job at a time), later a GPU PC or a cloud machine, without design changes.
- **Owners and admins** approve at Script and Preview; only a person can, and members can do everything else.
- **The owner** approves each new style's pilots and every code change to a style.

## Build order

Each milestone ends in something the owner can use.

1. **Style system and deploy.**
   - "Format" becomes "style" everywhere users see it.
   - Add the Styles page, the style tag and size on videos, the eight steps with the two stops, step notes, and `get_style`.
   - Add the per-video voice choice, with Claude's voice and music recommendation in the Script step note.
   - When the dashboard work is done, deploy to the free `workers.dev` address and bring `DEPLOY.md` up to date.

   *You can browse styles and drive a video's steps from claude.ai.*
2. **Pixel Machine (draft → published).**
   - Turn the RSA video's code into blocks, a parts kit and camera moves, in all three sizes.
   - Add `upload_asset` and `preview_asset` for parts-kit objects.
   - Pilot: the RSA video, remade through the studio, at least as good as the original.
3. **Assets and Library.** The Library page with its Sounds and Assets tabs, sound upload, SVG and GLB upload, restyling at render. *You upload a track and Claude uses it; Claude designs an object on claude.ai and it appears on-style.*
4. **Paper (draft → published).**
   - Rebuild it from `videos/vox-kit`, polished to the Pixel Machine bar.
   - Pilot: the gold video, remade through the studio.
5. **Clean-up.** Remove the four old formats (news, versus, listicle, explainer3d), which were never properly defined. Done on 2026-12-04: until the owner publishes Pixel Machine or Paper, the only videos the studio makes are their pilots.
