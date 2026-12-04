# Shorts Studio

A studio that holds the styles, steps and saved context for making short and long videos, while Claude and a worker do the thinking and rendering elsewhere.

## The studio and its people

**Studio**:
The web app that holds every video's state, files and step notes, and offers them to Claude over MCP.
_Avoid_: app (when the product is meant), platform

**Workspace**:
A group of people who share videos, files, workers and style settings; nothing crosses from one workspace to another.
_Avoid_: organization, team, account

**Owner**:
The person who runs a workspace and approves style pilots and style code changes; owners also approve stops.
_Avoid_: user

**Admin**:
A trusted person in a workspace who, like an owner, may approve stops and manage people and workers.
_Avoid_: moderator, manager

**Member**:
A person in a workspace who makes videos but does not approve stops or manage the workspace.
_Avoid_: user, collaborator

**Worker**:
A program on any machine that claims voice and render work from the studio and uploads the results.
_Avoid_: PC, GPU PC, render server

## Videos and steps

**Video**:
One piece of content being made, from idea to final MP4, in one style and one size.
_Avoid_: ticket, card, project, job

**Size**:
The shape of a video's frame: 9:16 (Shorts, Reels), 16:9 (YouTube) or 1:1.
_Avoid_: format, aspect, resolution

**Step**:
One stage a video passes through: Idea, Research, Script, Assets, Voice, Preview, Render, Final.
_Avoid_: stage, column, phase

**Stop**:
A step where the video waits for an owner or admin to approve it before moving on: Script and Preview. Claude never approves.
_Avoid_: gate, checkpoint, review step

**Step note**:
What a step saved alongside its output: sources used, decisions taken, what was left out and why, who did it with which model, and notes for the next step.
_Avoid_: log, comment, context

**Check**:
A rule a step's output must pass before the video can move on.
_Avoid_: validation, test, gate

## Styles

**Style**:
The reusable visual and audio language shared by many videos, defined once as code: style guide, blocks, settings, sound, camera moves, parts kit and checks.
_Avoid_: format, template, theme, look

**Style guide**:
The written description of a style's look, pacing, camera and script formula, which Claude follows when making a video in it.
_Avoid_: style bible, prompt, writing guide

**Block**:
A kind of scene a style can draw, such as an article card, a 3D map or an exploded machine, filled with each video's content.
_Avoid_: component, scene type, template

**Camera move**:
A named camera motion a style offers, such as push in, orbit or dive, which a video tunes for each scene.
_Avoid_: shot, animation, transition

**Parts kit**:
The set of parts, such as gears, housings, springs and screens, from which objects can be assembled as data in a style that draws objects.
_Avoid_: model library, primitives

**Draft style**:
A style still being proven by its pilot videos, usable only for those pilots.
_Avoid_: beta, unpublished

**Published style**:
A style the owner approved after watching its pilots, available to every workspace that switches it on.
_Avoid_: released, live

**Pilot**:
A video made in a draft style to prove it, which the owner watches before publishing the style.
_Avoid_: test video, sample

**Style version**:
A numbered state of a style. Each video is pinned to the version it was made with.
_Avoid_: release, revision

## Assets

**Asset**:
A file a video uses: an SVG, a 3D model, a parts-kit object, an image, a data table, an audio file or a sound recipe. An asset is always description, never code.
_Avoid_: media, resource, upload

**Restyling**:
What a style does to every asset at render time so it matches the style's shading, outlines, palette and strokes.
_Avoid_: theming, filtering

**Library**:
A workspace's reusable files: sounds usable by any style, and assets promoted from videos, each tagged with its style.
_Avoid_: asset store, catalog, media library

## Sound

**Voice**:
The narrator voice a video's lines are spoken in. The style gives a default; each video may choose another.
_Avoid_: speaker, TTS, narrator (for the voice itself)

**Sound**:
A music track or sound effect in the Library, uploaded by a person and usable by any style.
_Avoid_: audio, track (alone), clip (a clip is one spoken line)

**Sound recipe**:
A description from which the worker generates music or effects, given by a style as its fallback or made by Claude for one video.
_Avoid_: preset, synth patch

**Clip**:
The audio of one narration line in the video's voice.
_Avoid_: line audio, TTS file
