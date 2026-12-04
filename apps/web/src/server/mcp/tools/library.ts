// The workspace Library over MCP: list it, promote a video's asset into it,
// and take an entry into a video (assets for its script, sounds for its music
// and effects). Uploading sounds and removing entries are a person's actions
// in the web app.

import { z } from "zod";
import { getStyle } from "@studio/formats";
import { listLibraryAssets, listLibrarySounds, promoteAsset, PROMOTABLE_KINDS, takeLibraryItem, type LibraryAsset, type LibrarySound } from "../../core/library";
import { ok } from "../results";
import { READ_ONLY, WRITE_IDEMPOTENT, defineTool, videoArg, workspaceArg } from "./common";

const secs = (ms: number | null) => (ms == null ? "?" : ms >= 60_000 ? `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}` : `${(ms / 1000).toFixed(1)} s`);

export const soundLine = (s: LibrarySound) =>
  `- \`${s.ref}\` **${s.name}** · ${s.kind} · ${secs(s.durationMs)}${s.tempoBpm ? ` · ${s.tempoBpm} bpm` : ""}${s.tags.length ? ` · ${s.tags.join(", ")}` : ""}${s.license ? ` · licence: ${s.license}` : ""}${s.source ? ` · source: ${s.source}` : ""}`;
export const assetLine = (a: LibraryAsset) =>
  `- \`${a.ref}\` **${a.name}** · ${a.kind} · style ${a.styleId} v${a.styleVersion}${a.tags.length ? ` · ${a.tags.join(", ")}` : ""}${a.license ? ` · licence: ${a.license}${a.author ? `, ${a.author}` : ""}` : ""}${a.warnings ? ` · ${a.warnings} warning(s)` : ""}`;

export const listLibraryTool = defineTool({
  name: "list_library",
  title: "List the Library",
  description:
    'The workspace Library: Sounds (music tracks and effects people uploaded, usable in any style: kind, mood tags, tempo, length, optional licence and source) and Assets (objects, SVGs, models and images promoted from videos, each tagged with its style; usable by videos in that style). Filter by section, sound kind, style, asset kind and tags. Each entry has a `library:<id>` ref: name a sound in save_script\'s sound.music or sound.effects (ref "library:<id>"), and take an asset into a video with use_library_item. At Script, look here before making new music.',
  input: z.object({
    workspace: workspaceArg,
    section: z.enum(["sounds", "assets", "all"]).optional().describe("Default all."),
    soundKind: z.enum(["music", "effect"]).optional(),
    style: z.string().optional().describe("Assets tagged with this style id. (Sounds fit any style.)"),
    assetKind: z.enum(PROMOTABLE_KINDS).optional(),
    tags: z.array(z.string()).max(10).optional().describe("Entries with every one of these tags."),
    query: z.string().max(100).optional().describe("Words in the name."),
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const section = args.section ?? "all";
    const filter = { soundKind: args.soundKind, styleId: args.style, assetKind: args.assetKind, tags: args.tags, query: args.query };
    const sounds = section === "assets" ? [] : await listLibrarySounds(ctx, filter);
    const assets = section === "sounds" ? [] : await listLibraryAssets(ctx, filter);
    const out: string[] = [];
    if (section !== "assets") out.push(`## Sounds (${sounds.length})`, sounds.length ? sounds.map(soundLine).join("\n") : "None match. People upload sounds on the Library page.");
    if (section !== "sounds") {
      const styleName = args.style ? (getStyle(args.style)?.name ?? args.style) : null;
      out.push(`\n## Assets (${assets.length})${styleName ? ` in ${styleName}` : ""}`, assets.length ? assets.map(assetLine).join("\n") : "None match. promote_asset puts a good asset of a video here.");
    }
    return ok(out.join("\n"), { sounds, assets });
  },
});

export const promoteAssetTool = defineTool({
  name: "promote_asset",
  title: "Promote asset to the Library",
  description: `Copy a good asset of a video (${PROMOTABLE_KINDS.join(", ")}) into the workspace Library, tagged with the video's style, so later videos in that style use it with use_library_item instead of drawing it again. The video keeps its own asset; the Library keeps its own copy. Promoting the same asset again returns its existing entry. Promote only what has passed its checks and looked right in preview_asset or the stills.`,
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    asset: z.string().describe('The asset: "asset:<id>" or its id.'),
    name: z.string().max(80).optional().describe("Name in the Library; default the asset's name."),
    tags: z.array(z.string().max(40)).max(10).optional().describe('What it is, for finding it later, e.g. ["lock", "security"].'),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await promoteAsset(ctx, video.id, args.asset, { name: args.name, tags: args.tags });
    const e = r.entry;
    return ok(
      `${r.created ? "Promoted" : "Already in the Library:"} \`${e.ref}\` "${e.name}" (${e.kind}, ${e.styleId} v${e.styleVersion}) from #${video.number}. A later ${getStyle(e.styleId)?.name ?? e.styleId} video takes it with use_library_item.`,
      { created: r.created, entry: e },
    );
  },
});

export const useLibraryItemTool = defineTool({
  name: "use_library_item",
  title: "Use a Library entry in a video",
  description:
    'Give a video a Library entry as its own asset, without uploading it again: returns `asset:<id>`. A Library asset (an object, SVG, model or image) goes in the script where the style takes that kind; it must be tagged with the video\'s style. A Library sound can go in save_script\'s sound as ref "asset:<id>" (or name it there directly as "library:<id>", which calls this for you). Taking the same entry again returns the same asset. The video keeps its asset even if the entry is later removed from the Library.',
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    item: z.string().describe('The Library entry: "library:<id>" from list_library.'),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await takeLibraryItem(ctx, video.id, args.item);
    const a = r.asset;
    const where = a.kind === "sound" ? `Name it in save_script's sound (music or effects) as ref "asset:${a.id}", with a reason.` : `Put "asset:${a.id}" in the script where ${getStyle(video.styleId)?.name ?? video.styleId} takes that kind of asset (${a.kind}).`;
    return ok(
      `${r.created ? "Added" : "Already on"} #${video.number}: \`asset:${a.id}\` "${a.label ?? a.filename}" (${a.kind}) from ${args.item.startsWith("library:") ? args.item : `library:${args.item}`}. ${where}${r.warnings.length ? `\nNote: ${r.warnings.join(" ")}` : ""}`,
      { created: r.created, assetId: a.id, ref: `asset:${a.id}`, kind: a.kind, warnings: r.warnings },
    );
  },
});

export const libraryTools = [listLibraryTool, promoteAssetTool, useLibraryItemTool];
