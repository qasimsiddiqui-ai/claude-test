# Styles are code that grows, filled with data per video

A style is a versioned code package (style guide, blocks, camera moves, parts kit, sound, checks). Each video stores only data that fills the style's blocks: content, size, scene order, camera paths. When a video needs something the style can't draw, the style gains a new block through a code change approved by the owner; the video does not get its own code.

## Considered options

- **Fixed blocks, data only, never extended.** Rejected: the original formats worked this way and couldn't produce the RSA, Gates or gold videos, so those were written as one-off projects outside the studio.
- **Fresh code for every video** (how the RSA, Gates and gold videos were made in `videos/`). Rejected for the studio:
  - each video becomes a one-off program that is hard to check or re-render;
  - Claude-written code would run on the worker machine;
  - videos in one style drift apart.

## Consequences

- Videos in a style stay consistent and re-render the same way.
- Making videos needs no code, so it works from claude.ai.
- Making or extending a style needs Claude Code and repo access.
- The old formats (news, versus, listicle, explainer3d) are replaced by styles and removed once Pixel Machine and Paper work.
