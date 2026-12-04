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
The person who approves stops, style pilots and style code changes in a workspace.
_Avoid_: admin (a separate role), user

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
A step where the video waits for the owner's approval before moving on: Script and Preview.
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
A file a video's scenes use: an SVG, a 3D model, a parts-kit object, an image or a data table. An asset is always description, never code.
_Avoid_: media, resource, upload

**Restyling**:
What a style does to every asset at render time so it matches the style's shading, outlines, palette and strokes.
_Avoid_: theming, filtering

**Library**:
A style's shared assets in one workspace, promoted from videos so later videos can reuse them.
_Avoid_: asset store, catalog
