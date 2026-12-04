// Videos: listing, reading, creating, editing the idea, moving between steps,
// comments. Stops and step notes are in ./steps.ts.

import { z } from "zod";
import { STEP_LABELS, StepSchema, StepStatusSchema, isStop, type Step } from "@studio/contracts";
import { SIZES } from "@studio/video-spec";
import type { VideoRow } from "@studio/db";
import { getStyle } from "@studio/styles";
import type { Ctx } from "../../context";
import { addComment, createVideo, moveVideo, updateFinal, updateIdea } from "../../core/pipeline";
import { availableStyles, loadVideoState, stepIndex } from "../../core/state";
import { checkStepExit, nextStep } from "../../core/steps";
import { commentViews, videoDetailView, type VideoDetailView } from "../../core/views";
import { clip, countIssues, issuesMarkdown, seconds } from "../refs";
import { fail, issuesJson, ok } from "../results";
import type { McpSession } from "../session";
import { READ_ONLY, WRITE, WRITE_IDEMPOTENT, defineTool, videoArg, workspaceArg } from "./common";
import { approvalLine, noteMarkdown } from "./steps";

export function videoLink(session: McpSession, v: Pick<VideoRow, "number">) {
  return `${session.appUrl()}/videos/${v.number}`;
}

/** What stops the video from moving on, or that it can. */
async function blocker(ctx: Ctx, v: VideoRow): Promise<{ next: Step | null; ready: boolean; blockedBy: string[] }> {
  const state = await loadVideoState(ctx, v);
  const step = state.step;
  const next = nextStep(step, state);
  if (!next) return { next: null, ready: false, blockedBy: [] };
  const check = checkStepExit(step, state);
  const blockedBy = check.issues.filter((i) => i.severity === "error").map((i) => i.message);
  if (check.ok && isStop(step) && !state.approvals[step].valid) {
    const a = state.approvals[step];
    blockedBy.push(
      a.decision === "changes_requested"
        ? `Changes requested at the ${STEP_LABELS[step]} stop: ${a.decisionNote ?? ""}`
        : `Waiting at the ${STEP_LABELS[step]} stop for an owner or admin to approve${a.requestedAt ? " (requested)" : " (not requested yet: request_approval)"}.`,
    );
  }
  return { next, ready: blockedBy.length === 0, blockedBy };
}

// ---------------------------------------------------------------------------

export const listWorkspaces = defineTool({
  name: "list_workspaces",
  title: "List workspaces",
  description:
    "The workspaces you can work in, with your role. Every other tool takes an optional `workspace` (id or slug); without it the first workspace listed here is used.",
  input: z.object({}),
  annotations: READ_ONLY,
  async run(_args, session) {
    const all = await session.workspaces();
    if (all.length === 0) return ok("You are not a member of any workspace yet. Open the app once to create one, or ask the owner for an invitation.", { workspaces: [] });
    const lines = all.map((w, i) => `- **${w.name}**: slug \`${w.slug ?? "-"}\`, id \`${w.id}\`, role ${w.role ?? "member"}${i === 0 ? " (default)" : ""}`);
    return ok(`${all.length} workspace(s):\n${lines.join("\n")}`, {
      workspaces: all.map((w, i) => ({ id: w.id, name: w.name, slug: w.slug, role: w.role, default: i === 0 })),
    });
  },
});

export const listVideos = defineTool({
  name: "list_videos",
  title: "List videos",
  description:
    "The board: each video with its number, title, style, size, step (column), step status and what stops it from moving on (a failed check, or waiting at a stop for an owner or admin). Filter by step, status or a search on title/angle. Start here to find the video the user means, then call get_video for everything about it.",
  input: z.object({
    workspace: workspaceArg,
    step: StepSchema.optional().describe("Only videos in this step."),
    status: StepStatusSchema.optional().describe("Only videos whose current step has this status (needs_review at Script or Preview: waiting for approval)."),
    search: z.string().optional().describe("Case-insensitive text to find in the title or angle."),
    includeArchived: z.boolean().optional().describe("Include archived videos. Default false."),
    limit: z.number().int().min(1).max(100).optional().describe("Maximum videos to return (default 30)."),
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    let rows = await ctx.repo.videos.list({ includeArchived: args.includeArchived });
    if (args.step) rows = rows.filter((v) => v.step === args.step);
    if (args.status) rows = rows.filter((v) => v.stepStatus === args.status);
    if (args.search?.trim()) {
      const q = args.search.trim().toLowerCase();
      rows = rows.filter((v) => v.title.toLowerCase().includes(q) || (v.angle ?? "").toLowerCase().includes(q));
    }
    rows.sort((a, b) => stepIndex(a.step) - stepIndex(b.step) || a.position - b.position);
    const total = rows.length;
    rows = rows.slice(0, args.limit ?? 30);
    const active = await ctx.repo.jobs.active();
    const items = await Promise.all(
      rows.map(async (v) => {
        const b = await blocker(ctx, v);
        const job = active.find((j) => j.videoId === v.id && j.status === "running") ?? active.find((j) => j.videoId === v.id);
        return {
          number: v.number,
          id: v.id,
          title: v.title,
          style: v.styleId,
          styleVersion: v.styleVersion,
          styleGone: !getStyle(v.styleId, v.styleVersion),
          size: v.size,
          step: v.step as Step,
          status: getStyle(v.styleId, v.styleVersion) ? v.stepStatus : "todo",
          finished: v.step === "final",
          archived: Boolean(v.archivedAt),
          next: b.next,
          readyToMove: b.ready,
          blockedBy: b.blockedBy.slice(0, 3),
          job: job ? { id: job.id, type: job.type, status: job.status, progress: job.progress } : null,
        };
      }),
    );
    if (items.length === 0) return ok(total === 0 && !args.step && !args.status && !args.search ? "No videos yet. Create one with create_video." : "No videos match.", { videos: [], total });
    const lines = items.map((v) => {
      const head = `- **#${v.number} ${v.title}** · ${v.style} · ${v.size} · ${STEP_LABELS[v.step]} (${v.status})${v.styleGone ? " · style no longer available" : ""}${v.archived ? " · archived" : ""}`;
      const job = v.job ? ` · ${v.job.type} job ${v.job.status}${v.job.status === "running" ? ` ${Math.round(v.job.progress * 100)}%` : ""}` : "";
      const nxt = !v.next ? "" : v.readyToMove ? `\n  ready to move to ${STEP_LABELS[v.next]}` : `\n  to reach ${STEP_LABELS[v.next]}: ${v.blockedBy.map((m) => clip(m, 120)).join("; ")}`;
      return head + job + nxt;
    });
    const more = total > items.length ? `\n\n(${total - items.length} more not shown; narrow with step/status/search or raise limit.)` : "";
    return ok(`${total} video(s):\n${lines.join("\n")}${more}`, { videos: items, total });
  },
});

const ASSET_KIND_LABEL: Record<string, string> = {
  parts: "parts-kit object (restyled at render)",
  svg: "SVG (sanitised; restyled at render)",
  model: "3D model (restyled at render)",
  data: "data table",
  sound: "audio file",
  sound_recipe: "sound recipe",
};

function detailMarkdown(d: VideoDetailView, session: McpSession, includeScript: boolean): string {
  const v = d.video;
  const out: string[] = [];
  out.push(`# #${v.number} ${v.title}`);
  const sizeRange = d.style?.sizes.find((s) => s.size === v.size);
  const len = sizeRange ? ` (the style allows ${sizeRange.lengthSeconds.min}–${sizeRange.lengthSeconds.max}s at ${v.size})` : "";
  out.push(
    `Style: ${d.style?.name ?? v.styleId} (\`${v.styleId}\` v${v.styleVersion}${v.pilot ? ", pilot" : ""}) · Size: ${v.size} · Language: ${v.language} · Step: **${STEP_LABELS[v.step]}** (${v.stepStatus}) · Estimated length: ${seconds(d.estimatedSeconds)}${len}`,
  );
  out.push(`id \`${v.id}\` · ${videoLink(session, v)}`);
  if (d.styleGone) out.push(`\n**${d.styleGone}**`);

  out.push(`\n## Idea\nAngle: ${v.angle?.trim() || "(none yet)"}`);

  out.push(`\n## Research (brief ${v.briefReady ? "marked ready" : "not marked ready"})`);
  out.push(v.brief?.trim() ? v.brief.trim() : "(no brief yet)");
  if (d.sources.length) {
    out.push("\nSources:");
    d.sources.forEach((s, i) => {
      const meta = [s.title, s.publisher, s.publishedAt].filter(Boolean).join(", ");
      out.push(`${i + 1}. ${s.fact} (${meta ? `${meta}: ` : ""}${s.url})`);
    });
  } else out.push("Sources: none");

  out.push("\n## Script");
  if (!v.spec) out.push("(no script yet)");
  else {
    const spec = v.spec as { scenes?: { lines?: unknown[] }[] };
    const scenes = spec.scenes?.length ?? 0;
    const lines = spec.scenes?.reduce((n, s) => n + (s.lines?.length ?? 0), 0) ?? 0;
    const c = countIssues(d.specIssues);
    out.push(`${scenes} scenes, ${lines} lines. Validation: ${c.errors} error(s), ${c.warnings} warning(s).`);
    if (d.specIssues.length) out.push(issuesMarkdown(d.specIssues, { max: 20 }));
    if (includeScript) out.push("Spec JSON:\n```json\n" + JSON.stringify(v.spec) + "\n```");
    else out.push("(script JSON left out; call get_video with includeScript true to see it)");
  }

  out.push("\n## Sound");
  const own = v.voice as { provider?: string; voiceId?: string } | null;
  const voiceSource = own?.provider ? "the video's own" : "the style's default";
  out.push(d.silent ? `Voice: none (no narration; the Voice step is skipped).` : `Voice: \`${d.voice!.provider}/${d.voice!.voiceId}\` (${voiceSource})${d.sound?.voiceReason ? `: ${d.sound.voiceReason}` : ""}`);
  const pick = (p: NonNullable<typeof d.sound>["effects"][number]) =>
    [p.ref ? `\`${p.ref}\`${p.name ? ` "${p.name}"` : ""}${p.assetKind === "sound_recipe" ? " (recipe)" : ""}${p.library ? ` from ${p.library}` : ""}` : "", p.tags?.join(", "), p.description].filter(Boolean).join(" · ");
  out.push(`Music: ${d.sound?.music ? `${pick(d.sound.music)}: ${d.sound.music.reason}` : `none recommended (style tags: ${d.style?.sound.musicTags.join(", ") || "none"})`}`);
  if (d.sound?.effects.length) for (const e of d.sound.effects) out.push(`- effect ${pick(e)}: ${e.reason}`);
  if (d.sound?.confirmedBy) out.push(`Confirmed at the Script stop on ${d.sound.confirmedBy.at}.`);

  out.push("\n## Assets");
  if (d.images.length === 0 && d.assets.length === 0 && d.missingImages.length === 0) out.push("None.");
  for (const o of d.assets)
    out.push(
      `- \`${o.ref}\`${o.name ? ` "${o.name}"` : ""} · ${ASSET_KIND_LABEL[o.kind] ?? o.kind} · ${o.used ? "used" : "not used"}${o.warnings.length ? ` · ${o.warnings.length} warning(s)` : ""}${o.library ? ` · from library:${o.library.id}` : o.libraryId ? ` · in the Library as library:${o.libraryId}` : ""}`,
    );
  for (const a of d.images) {
    out.push(
      `- \`${a.ref}\`${a.label ? ` "${a.label}"` : ""} · image · ${a.used ? "used" : "not used"} · licence: ${a.license ?? "MISSING"} · author: ${a.author ?? "MISSING"}${a.sourceUrl ? ` · source: ${a.sourceUrl}` : ""}${a.width ? ` · ${a.width}×${a.height}` : ""}`,
    );
  }
  for (const id of d.missingImages) out.push(`- \`asset:${id}\` · used by the script but NOT uploaded`);

  if (!d.silent) {
    out.push("\n## Voice clips");
    const fresh = d.lines.filter((l) => l.fresh).length;
    out.push(`${fresh}/${d.lines.length} lines have an up-to-date clip.`);
    const weak = d.lines.filter((l) => l.fresh && l.transcriptScore !== null && l.transcriptScore < 0.85);
    for (const l of weak) out.push(`- line ${l.lineId} may be garbled: heard "${clip(l.transcript, 80)}"`);
    // Word timings (seconds from the line's start): what word anchors and captions land on.
    const timed = d.lines.filter((l) => l.fresh && l.clip);
    if (timed.length) out.push("Clips and word timings (s from the line's start; word anchors resolve to these):");
    for (const l of timed)
      out.push(
        `- \`${l.lineId}\` ${((l.clip!.durationMs ?? 0) / 1000).toFixed(2)} s${l.transcriptScore !== null ? ` · transcript ${Math.round(l.transcriptScore * 100)}%` : ""}: ${
          l.words ? l.words.map((w) => `${w.word}@${(w.startMs / 1000).toFixed(2)}`).join(" ") : "no word timings (an older clip: anchors use reading pace)"
        }`,
      );
  }

  out.push("\n## Preview and render");
  out.push(
    `Stills: ${d.stills.length ? `${d.stills.length} (${d.stillsFresh ? "up to date" : "out of date"})` : "none"} · Draft: ${d.draft ? (d.draft.fresh ? "up to date" : "out of date") : "none"} · Final: ${d.final ? (d.final.fresh ? "up to date" : "out of date") : "none"}`,
  );
  // Links (valid 6 hours) so a client that can fetch files can watch the draft and download the final MP4.
  if (d.draft) out.push(`Draft MP4 (low resolution): ${d.draft.url}`);
  if (d.final) out.push(`Final MP4: ${d.final.downloadUrl}`);
  if (v.step === "final") out.push(`Caption: ${v.caption ?? "(none)"} · Hashtags: ${v.hashtags ?? "(none)"}`);

  out.push("\n## Steps (what must be true to leave each one)");
  for (const s of d.steps) {
    const here = s.current ? " ← current" : "";
    const stop = s.stop ? " [stop]" : "";
    let line: string;
    if (s.skipped) line = `- ${s.label}${stop}: skipped${here}`;
    else if (s.check.ok) line = `- ${s.label}${stop}: ok${here}`;
    else {
      const errors = s.check.issues.filter((i) => i.severity === "error");
      const more = errors.length > 4 ? ` (+${errors.length - 4} more)` : "";
      line = `- ${s.label}${stop}: ${errors.slice(0, 4).map((i) => clip(i.message, 140)).join(" ")}${more}${here}`;
    }
    if (s.approval) line += `\n  approval: ${approvalLine(s.approval)}`;
    out.push(line);
  }

  const notes = d.steps.filter((s) => s.note);
  out.push("\n## Step notes (latest per step; list_step_notes has every one)");
  if (notes.length === 0) out.push("None yet. Save one with save_step_note after each step you do.");
  for (const s of notes) out.push(noteMarkdown(s.note!));

  if (d.jobs.length) {
    out.push("\n## Recent jobs");
    for (const j of d.jobs.slice(0, 5)) {
      out.push(`- \`${j.id}\` ${j.type} · ${j.status}${j.status === "running" ? ` ${Math.round(j.progress * 100)}%` : ""}${j.error ? ` · error: ${clip(j.error, 160)}` : ""} · ${j.createdAt}`);
    }
  }
  if (d.comments.length) {
    out.push("\n## Comments (oldest first)");
    const older = d.comments.length - RECENT_COMMENTS;
    if (older > 0) out.push(`${older} older comment(s) not shown; list_comments has them all.`);
    for (const c of d.comments.slice(-RECENT_COMMENTS)) out.push(commentLine(c, 300));
  }
  return out.join("\n");
}

const RECENT_COMMENTS = 6;

type CommentView = VideoDetailView["comments"][number];

function commentLine(c: CommentView, max: number) {
  const tag = c.step ? ` [${STEP_LABELS[c.step]}]` : "";
  return `- ${c.authorName ?? "someone"}${c.viaClaude ? " (via Claude)" : ""}, ${c.createdAt}${tag}: ${clip(c.body, max)}`;
}

const commentJson = ({ authorImage: _i, ...c }: CommentView) => c;

export const getVideo = defineTool({
  name: "get_video",
  title: "Get video",
  description:
    "Everything about one video, enough to continue where another session stopped: idea, style, size and language; research brief with sources; the script (spec JSON) with its validation issues; voice, music and effects with their reasons; assets with licence and author, and the style objects (parts-kit) uploaded for it; voice clip, stills and render state, with 6-hour links to the draft and the final MP4 (download them with any HTTP client); every step's check (what is missing to move on), the approval at each stop (requested, approved or changes requested, by whom, with notes); the latest step note per step; recent jobs and comments. Read this first, every time you pick up a video.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    includeScript: z.boolean().optional().describe("Include the script JSON (default true). Set false for a shorter answer."),
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const d = await videoDetailView(ctx, video);
    const structured = {
      video: { ...d.video, link: videoLink(session, d.video) },
      style: d.style ? { id: d.style.id, version: d.style.version, name: d.style.name, status: d.style.status, sizes: d.style.sizes } : null,
      styleGone: d.styleGone,
      estimatedSeconds: d.estimatedSeconds,
      sources: d.sources,
      specIssues: issuesJson(d.specIssues),
      sound: { voice: d.voice, silent: d.silent, recommendation: d.sound },
      assets: d.images.map(({ url: _url, ...a }) => a),
      missingAssets: d.missingImages.map((id) => `asset:${id}`),
      voiceClips: {
        complete: d.audioComplete,
        lines: d.lines.map((l) => ({ lineId: l.lineId, fresh: l.fresh, durationMs: l.clip?.durationMs ?? null, transcriptScore: l.transcriptScore, words: l.words })),
      },
      stills: { count: d.stills.length, fresh: d.stillsFresh },
      objects: d.assets.map((o) => ({ ref: o.ref, kind: o.kind, name: o.name, used: o.used, warnings: o.warnings.length, summary: o.summary, library: o.libraryId ? `library:${o.libraryId}` : null })),
      draft: d.draft ? { id: d.draft.id, fresh: d.draft.fresh, url: d.draft.url } : null,
      final: d.final ? { id: d.final.id, fresh: d.final.fresh, url: d.final.url, downloadUrl: d.final.downloadUrl } : null,
      steps: d.steps.map((s) => ({
        step: s.step,
        stop: s.stop,
        current: s.current,
        skipped: s.skipped,
        status: s.status,
        ok: s.check.ok,
        issues: issuesJson(s.check.issues),
        approval: s.approval,
        note: s.note,
      })),
      jobs: d.jobs.slice(0, 5),
      comments: d.comments.slice(-RECENT_COMMENTS).map(commentJson),
      commentCount: d.comments.length,
      stepNoteCount: d.stepNotes.length,
    };
    return ok(detailMarkdown(d, session, args.includeScript ?? true), structured);
  },
});

export const createVideoTool = defineTool({
  name: "create_video",
  title: "Create video",
  description:
    "Create a new video in the Idea step, in a style and a size. Pick a style id from list_styles; the size must be one the style draws. In a draft style (not yet published by the owner) only an owner or admin can start a video, and it is one of the style's pilots. The angle is one or two sentences on what makes this video worth watching. Returns the new video number. Next: get_style to learn the style, then research.",
  input: z.object({
    workspace: workspaceArg,
    title: z.string().min(1).max(200).describe('Working title, e.g. "Why central banks keep buying gold".'),
    style: z.string().describe('Style id from list_styles, e.g. "paper".'),
    size: z.enum(SIZES).optional().describe('Frame size: "9:16" (Shorts, Reels; default), "16:9" (YouTube) or "1:1".'),
    language: z.literal("en").optional().describe('Narration language; English ("en") only for now.'),
    angle: z.string().max(2000).optional().describe("The angle: what the video says and why someone would watch it."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const styles = await availableStyles(ctx);
    if (!styles.some((s) => s.id === args.style)) {
      return fail(`Style "${args.style}" is not available in this workspace. Available: ${styles.map((s) => `\`${s.id}\` (${s.name})`).join(", ")}.`);
    }
    const v = await createVideo(ctx, { title: args.title, styleId: args.style, size: args.size, language: args.language, angle: args.angle });
    return ok(
      `Created **#${v.number} ${v.title}** (${v.styleId} v${v.styleVersion}, ${v.size}) in Idea. ${videoLink(session, v)}\n\nNext: get_style("${v.styleId}") for the style guide, blocks and sound, research the topic, then save_research with a step note.`,
      { number: v.number, id: v.id, title: v.title, style: v.styleId, styleVersion: v.styleVersion, size: v.size, language: v.language, step: v.step, link: videoLink(session, v) },
    );
  },
});

export const updateIdeaTool = defineTool({
  name: "update_idea",
  title: "Update idea",
  description:
    "Change a video's title, angle, style or size. Style and size can only change before a script exists. Leave out the fields you are not changing.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    title: z.string().min(1).max(200).optional(),
    angle: z.string().max(2000).nullable().optional().describe("New angle; null clears it."),
    style: z.string().optional().describe("New style id (only before a script exists)."),
    size: z.enum(SIZES).optional().describe("New size (only before a script exists, and one the style draws)."),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    if (args.title === undefined && args.angle === undefined && args.style === undefined && args.size === undefined) return fail("Nothing to change: pass title, angle, style or size.");
    const v = await updateIdea(ctx, video.id, { title: args.title, angle: args.angle, styleId: args.style, size: args.size });
    return ok(`Updated #${v.number}: "${v.title}" · ${v.styleId} v${v.styleVersion} · ${v.size} · angle: ${v.angle ?? "(none)"}`, {
      number: v.number,
      title: v.title,
      angle: v.angle,
      style: v.styleId,
      styleVersion: v.styleVersion,
      size: v.size,
    });
  },
});

export const updateFinalTool = defineTool({
  name: "update_final",
  title: "Update caption and hashtags",
  description:
    "Write the caption and hashtags shown with the final MP4 (the Final step: MP4, caption, hashtags, ready to download). Write them from the script and the research, in the video's language; leave out a field to keep it, null clears it. Works at any step; people see and edit them on the Final tab.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    caption: z.string().max(5000).nullable().optional().describe("The post caption: one or two sentences, no hashtags."),
    hashtags: z.string().max(2000).nullable().optional().describe('Space-separated hashtags, e.g. "#rsa #cryptography #pixelart".'),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    if (args.caption === undefined && args.hashtags === undefined) return fail("Nothing to change: pass caption or hashtags.");
    const { video: v } = await updateFinal(ctx, video.id, { caption: args.caption, hashtags: args.hashtags });
    return ok(`Updated #${v.number}: caption: ${v.caption ?? "(none)"} · hashtags: ${v.hashtags ?? "(none)"}`, { number: v.number, caption: v.caption, hashtags: v.hashtags });
  },
});

export const moveVideoTool = defineTool({
  name: "move_video",
  title: "Move video",
  description:
    "Move a video to another step: idea, research, script, assets, voice, preview, render, final. Moving forward runs the check of every step it leaves; if one fails the video stays and you get the list of what is missing. Script and Preview are stops: the video moves past them only after an owner or admin approves in the web app (moving asks for approval for you; you cannot approve). Steps the video does not need are skipped: Assets when the script uses no assets, Voice when there is no narration. Entering Voice queues the voice clips; entering Preview queues stills and a draft; entering Render queues the final render, and the video reaches Final by itself when that render passes its file checks. Moving back is always allowed and deletes nothing.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    to: StepSchema.describe("Target step."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await moveVideo(ctx, video.id, args.to);
    if (!r.moved) {
      const head = r.waitingForApproval
        ? r.approvalRequested
          ? `#${video.number} waits at the ${STEP_LABELS[r.blockedAt]} stop: an owner or admin approves it in the web app, and approval has been asked for. Read the answer later with get_video; do not wait in a loop.`
          : `#${video.number} stays in ${STEP_LABELS[video.step as Step]}: ${STEP_LABELS[r.blockedAt]} is a stop. Move it to ${STEP_LABELS[r.blockedAt]} first; it waits there for an owner or admin.`
        : `#${video.number} stays in ${STEP_LABELS[video.step as Step]}: the ${STEP_LABELS[r.blockedAt]} check failed.\n\n${issuesMarkdown(r.issues)}`;
      return fail(head, { moved: false, blockedAt: r.blockedAt, waitingForApproval: r.waitingForApproval, approvalRequested: r.approvalRequested, issues: issuesJson(r.issues) });
    }
    const skipped = r.skipped.length ? ` Skipped: ${r.skipped.map((s) => STEP_LABELS[s]).join(", ")}.` : "";
    const queued = r.queued.length ? ` Queued job(s) for a worker: ${r.queued.map((id) => `\`${id}\``).join(", ")} (follow with get_job).` : "";
    return ok(`Moved #${r.video.number} to **${STEP_LABELS[r.video.step as Step]}** (${r.video.stepStatus}).${skipped}${queued}`, {
      moved: true,
      step: r.video.step,
      status: r.video.stepStatus,
      skipped: r.skipped,
      queuedJobIds: r.queued,
    });
  },
});

export const addCommentTool = defineTool({
  name: "add_comment",
  title: "Add comment",
  description:
    "Leave a note on the video for the team (shown as \"via Claude\"). Use it for questions and hand-overs addressed to people; record how and why you did a step with save_step_note instead.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    body: z.string().min(1).max(5000).describe("Markdown text."),
    step: StepSchema.optional().describe("The step the note is about (e.g. research when it concerns the sources). Shown as a tag on the comment."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const c = await addComment(ctx, video.id, args.body, args.step);
    return ok(`Comment added to #${video.number}${args.step ? ` (${STEP_LABELS[args.step]})` : ""}.`, { commentId: c.id });
  },
});

export const listCommentsTool = defineTool({
  name: "list_comments",
  title: "List comments",
  description:
    "Every comment on a video in full, oldest first, with author, \"via Claude\" marker and the step it is tagged with. get_video shows only the newest few, shortened; read this when people may have left instructions earlier in the thread.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const comments = await commentViews(ctx, video.id);
    if (comments.length === 0) return ok(`No comments on #${video.number} yet.`, { comments: [] });
    return ok(`${comments.length} comment(s) on #${video.number}, oldest first:\n${comments.map((c) => commentLine(c, Infinity)).join("\n")}`, {
      comments: comments.map(commentJson),
    });
  },
});

export const videoTools = [listWorkspaces, listVideos, getVideo, createVideoTool, updateIdeaTool, updateFinalTool, moveVideoTool, addCommentTool, listCommentsTool];
