# Video assets are description, restyled at render

Claude may give a video its own visuals, even from claude.ai. These can be SVGs (with scripts and external content removed), glTF/GLB models, parts-kit JSON, images, data tables, audio files or sound recipes (data the worker turns into music), but never JavaScript or other code. The style restyles every asset at render time: its own shading, outlines and palette for 3D, and normalised strokes and colours for SVG. Checks warn about what restyling can't fix.

## Considered options

- **Accept three.js or JS code as an asset.** Rejected: it would run code from a chat on the worker machine, outside the reviewed path that style code goes through ([ADR-0001](0001-styles-are-code-that-grows.md)).
- **Require assets to arrive already on-style.** Rejected: a style guide alone can't keep hundreds of hand-made assets consistent; the renderer can.
