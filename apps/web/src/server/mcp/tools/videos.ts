// Tickets: listing, reading, creating, editing the idea, moving cards, comments.

import { z } from "zod";
import { STAGES, STAGE_LABELS, StageSchema, StageStatusSchema, type Stage } from "@studio/contracts";
import type { VideoRow } from "@studio/db";
import type { Ctx } from "../../context";
import { addComment, checkStageExit, createVideo, enabledFormats, moveVideo, updateIdea } from "../../core/pipeline";
import { loadVideoState, stageIndex } from "../../core/state";
import { commentViews, videoDetailView, type VideoDetailView } from "../../core/views";
import { clip, countIssues, issuesMarkdown, seconds } from "../refs";
import { fail, issuesJson, ok } from "../results";
import type { McpSession } from "../session";
import { READ_ONLY, WRITE, WRITE_IDEMPOTENT, defineTool, videoArg, workspaceArg } from "./common";

const nextStage = (s: Stage): Stage | null => STAGES[stageIndex(s) + 1] ?? null;

function videoLink(session: McpSession, v: Pick<VideoRow, "number">) {
  return `${session.appUrl()}/videos/${v.number}`;
}

/** One line on what stops the card from moving on, or that it can move. */
async function blocker(ctx: Ctx, v: VideoRow): Promise<{ next: Stage | null; ready: boolean; blockedBy: string[] }> {
  const stage = v.stage as Stage;
  const next = nextStage(stage);
  if (!next) return { next: null, ready: Boolean(v.approvedAt), blockedBy: v.approvedAt ? [] : ["Waiting for a person to approve it."] };
  const state = await loadVideoState(ctx, v);
  const check = checkStageExit(stage, state);
  return { next, ready: check.ok, blockedBy: check.issues.filter((i) => i.severity === "error").map((i) => i.message) };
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
    "The board: each video with its number, title, format, stage (column), stage status and what blocks it from moving to the next stage. Filter by stage, status or a search on title/angle. Start here to find the video the user means, then call get_video for the full ticket.",
  input: z.object({
    workspace: workspaceArg,
    stage: StageSchema.optional().describe("Only videos in this column."),
    status: StageStatusSchema.optional().describe("Only videos whose current stage has this status."),
    search: z.string().optional().describe("Case-insensitive text to find in the title or angle."),
    includeArchived: z.boolean().optional().describe("Include archived videos. Default false."),
    limit: z.number().int().min(1).max(100).optional().describe("Maximum videos to return (default 30)."),
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    let rows = await ctx.repo.videos.list({ includeArchived: args.includeArchived });
    if (args.stage) rows = rows.filter((v) => v.stage === args.stage);
    if (args.status) rows = rows.filter((v) => v.stageStatus === args.status);
    if (args.search?.trim()) {
      const q = args.search.trim().toLowerCase();
      rows = rows.filter((v) => v.title.toLowerCase().includes(q) || (v.angle ?? "").toLowerCase().includes(q));
    }
    rows.sort((a, b) => stageIndex(a.stage) - stageIndex(b.stage) || a.position - b.position);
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
          format: v.formatId,
          stage: v.stage as Stage,
          status: v.stageStatus,
          approved: Boolean(v.approvedAt),
          archived: Boolean(v.archivedAt),
          next: b.next,
          readyToMove: b.ready,
          blockedBy: b.blockedBy.slice(0, 3),
          job: job ? { id: job.id, type: job.type, status: job.status, progress: job.progress } : null,
        };
      }),
    );
    if (items.length === 0) return ok(total === 0 && !args.stage && !args.status && !args.search ? "No videos yet. Create one with create_video." : "No videos match.", { videos: [], total });
    const lines = items.map((v) => {
      const head = `- **#${v.number} ${v.title}** · ${v.format} · ${STAGE_LABELS[v.stage]} (${v.status})${v.approved ? " · approved" : ""}${v.archived ? " · archived" : ""}`;
      const job = v.job ? ` · ${v.job.type} job ${v.job.status}${v.job.status === "running" ? ` ${Math.round(v.job.progress * 100)}%` : ""}` : "";
      const nxt = !v.next ? "" : v.readyToMove ? `\n  ready to move to ${STAGE_LABELS[v.next]}` : `\n  to reach ${STAGE_LABELS[v.next]}: ${v.blockedBy.map((m) => clip(m, 120)).join("; ")}`;
      return head + job + nxt;
    });
    const more = total > items.length ? `\n\n(${total - items.length} more not shown; narrow with stage/status/search or raise limit.)` : "";
    return ok(`${total} video(s):\n${lines.join("\n")}${more}`, { videos: items, total });
  },
});

function detailMarkdown(d: VideoDetailView, session: McpSession, includeScript: boolean): string {
  const v = d.video;
  const out: string[] = [];
  out.push(`# #${v.number} ${v.title}`);
  const len = d.format ? ` (format allows ${d.format.lengthSeconds.min}–${d.format.lengthSeconds.max}s)` : "";
  out.push(
    `Format: ${d.format?.name ?? v.formatId} (\`${v.formatId}\` v${v.formatVersion}) · Stage: **${STAGE_LABELS[v.stage]}** (${v.stageStatus})${v.approvedAt ? " · approved" : ""} · Estimated length: ${seconds(d.estimatedSeconds)}${len}`,
  );
  out.push(`id \`${v.id}\` · ${videoLink(session, v)}`);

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

  out.push("\n## Images");
  if (d.images.length === 0 && d.missingImages.length === 0) out.push("None.");
  for (const a of d.images) {
    out.push(
      `- \`${a.ref}\`${a.label ? ` "${a.label}"` : ""} · ${a.used ? "used" : "not used"} · licence: ${a.license ?? "MISSING"} · author: ${a.author ?? "MISSING"}${a.sourceUrl ? ` · source: ${a.sourceUrl}` : ""}${a.width ? ` · ${a.width}×${a.height}` : ""}`,
    );
  }
  for (const id of d.missingImages) out.push(`- \`asset:${id}\` · used by the script but NOT uploaded`);

  out.push("\n## Audio");
  if (d.silent) out.push("Silent video (no voice).");
  else {
    const fresh = d.lines.filter((l) => l.fresh).length;
    out.push(`Voice: ${d.voice ? `${d.voice.provider}/${d.voice.voiceId}` : "default"} · ${fresh}/${d.lines.length} lines have an up-to-date clip · ${d.audioReviewed ? "reviewed" : "not reviewed"}`);
    const weak = d.lines.filter((l) => l.fresh && l.transcriptScore !== null && l.transcriptScore < 0.85);
    for (const l of weak) out.push(`- line ${l.lineId} may be garbled: heard "${clip(l.transcript, 80)}"`);
  }

  out.push("\n## Video");
  out.push(
    `Stills: ${d.stills.length ? `${d.stills.length} (${d.stillsFresh ? "up to date" : "out of date"})` : "none"} · Draft: ${d.draft ? (d.draft.fresh ? "up to date" : "out of date") : "none"} · Final: ${d.final ? (d.final.fresh ? "up to date" : "out of date") : "none"}${d.videoReviewed ? " · reviewed" : ""}`,
  );

  out.push("\n## Stage checks (what must be true to leave each stage)");
  for (const c of d.checks) {
    const here = c.stage === v.stage ? " ← current" : "";
    if (c.ok) out.push(`- ${STAGE_LABELS[c.stage]}: ok${here}`);
    else out.push(`- ${STAGE_LABELS[c.stage]}: ${c.issues.map((i) => clip(i.message, 140)).slice(0, 4).join("; ")}${c.issues.length > 4 ? ` (+${c.issues.length - 4})` : ""}${here}`);
  }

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
  const tag = c.stage ? ` [${STAGE_LABELS[c.stage]}]` : "";
  return `- ${c.authorName ?? "someone"}${c.viaClaude ? " (via Claude)" : ""}, ${c.createdAt}${tag}: ${clip(c.body, max)}`;
}

const commentJson = ({ authorImage: _i, ...c }: CommentView) => c;

export const getVideo = defineTool({
  name: "get_video",
  title: "Get video ticket",
  description:
    "The full ticket for one video: idea and angle, research brief with sources, the script (spec JSON) with its validation issues, images with licence/author, audio and render state, the check for every stage (what is missing to move on), recent jobs and comments. Read this before working on a video.",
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
      format: d.format,
      estimatedSeconds: d.estimatedSeconds,
      sources: d.sources,
      specIssues: issuesJson(d.specIssues),
      images: d.images.map(({ url: _url, ...a }) => a),
      missingImages: d.missingImages.map((id) => `asset:${id}`),
      audio: { silent: d.silent, voice: d.voice, complete: d.audioComplete, reviewed: d.audioReviewed, lines: d.lines.map((l) => ({ lineId: l.lineId, fresh: l.fresh, transcriptScore: l.transcriptScore })) },
      stills: { count: d.stills.length, fresh: d.stillsFresh },
      draft: d.draft ? { id: d.draft.id, fresh: d.draft.fresh } : null,
      final: d.final ? { id: d.final.id, fresh: d.final.fresh } : null,
      checks: d.checks.map((c) => ({ stage: c.stage, ok: c.ok, issues: issuesJson(c.issues) })),
      jobs: d.jobs.slice(0, 5),
      comments: d.comments.slice(-RECENT_COMMENTS).map(commentJson),
      commentCount: d.comments.length,
    };
    return ok(detailMarkdown(d, session, args.includeScript ?? true), structured);
  },
});

export const createVideoTool = defineTool({
  name: "create_video",
  title: "Create video",
  description:
    "Create a new ticket in the Idea column. Pick a format id from list_formats. The angle is one or two sentences on what makes this video worth watching. Returns the new video number. Next: get_format to learn how to write for the format, then research.",
  input: z.object({
    workspace: workspaceArg,
    title: z.string().min(1).max(200).describe("Working title, e.g. \"Pakistan's first astronaut\"."),
    format: z.string().describe("Format id from list_formats, e.g. \"news\"."),
    angle: z.string().max(2000).optional().describe("The angle: what the video says and why someone would watch it."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const formats = await enabledFormats(ctx);
    if (!formats.some((f) => f.id === args.format)) {
      return fail(`Format "${args.format}" is not available in this workspace. Available: ${formats.map((f) => `\`${f.id}\` (${f.name})`).join(", ")}.`);
    }
    const v = await createVideo(ctx, { title: args.title, formatId: args.format, angle: args.angle });
    return ok(
      `Created **#${v.number} ${v.title}** (${v.formatId} v${v.formatVersion}) in Idea. ${videoLink(session, v)}\n\nNext: get_format("${v.formatId}") for the writing guide and schema, research the topic, then save_research.`,
      { number: v.number, id: v.id, title: v.title, format: v.formatId, formatVersion: v.formatVersion, stage: v.stage, link: videoLink(session, v) },
    );
  },
});

export const updateIdeaTool = defineTool({
  name: "update_idea",
  title: "Update idea",
  description:
    "Change a video's title, angle or format. The format can only change before a script exists. Leave out the fields you are not changing.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    title: z.string().min(1).max(200).optional(),
    angle: z.string().max(2000).nullable().optional().describe("New angle; null clears it."),
    format: z.string().optional().describe("New format id (only before a script exists)."),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    if (args.title === undefined && args.angle === undefined && args.format === undefined) return fail("Nothing to change: pass title, angle or format.");
    const v = await updateIdea(ctx, video.id, { title: args.title, angle: args.angle, formatId: args.format });
    return ok(`Updated #${v.number}: "${v.title}" · ${v.formatId} v${v.formatVersion} · angle: ${v.angle ?? "(none)"}`, {
      number: v.number,
      title: v.title,
      angle: v.angle,
      format: v.formatId,
      formatVersion: v.formatVersion,
    });
  },
});

export const moveVideoTool = defineTool({
  name: "move_video",
  title: "Move video",
  description:
    "Move a card to another stage (column): idea, research, script, images, audio, video, final. Moving forward runs the check of every stage it leaves; if one fails the card stays and you get the list of what is missing. Moving into Audio queues voice generation; moving into Video queues stills and the final render on the PC. Moving backward is always allowed and deletes nothing. Do not move into Final or approve: that is for a person.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    to: StageSchema.describe("Target stage."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await moveVideo(ctx, video.id, args.to);
    if (!r.moved) {
      return fail(
        `#${video.number} stays in ${STAGE_LABELS[video.stage as Stage]}: the ${STAGE_LABELS[r.blockedAt]} check failed.\n\n${issuesMarkdown(r.issues)}`,
        { moved: false, blockedAt: r.blockedAt, issues: issuesJson(r.issues) },
      );
    }
    const queued = r.queued.length ? ` Queued job(s) on the PC: ${r.queued.map((id) => `\`${id}\``).join(", ")} (follow with get_job).` : "";
    return ok(`Moved #${r.video.number} to **${STAGE_LABELS[r.video.stage as Stage]}** (${r.video.stageStatus}).${queued}`, {
      moved: true,
      stage: r.video.stage,
      status: r.video.stageStatus,
      queuedJobIds: r.queued,
    });
  },
});

export const addCommentTool = defineTool({
  name: "add_comment",
  title: "Add comment",
  description:
    "Leave a note on the ticket for the team (shown as \"via Claude\"). Use it to hand over: what you did, what you could not verify, which images need a better licence, what a person should check.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    body: z.string().min(1).max(5000).describe("Markdown text."),
    stage: StageSchema.optional().describe("The stage the note is about (e.g. research when it concerns the sources). Shown as a tag on the comment."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const c = await addComment(ctx, video.id, args.body, args.stage);
    return ok(`Comment added to #${video.number}${args.stage ? ` (${STAGE_LABELS[args.stage]})` : ""}.`, { commentId: c.id });
  },
});

export const listCommentsTool = defineTool({
  name: "list_comments",
  title: "List comments",
  description:
    "Every comment on a ticket in full, oldest first, with author, \"via Claude\" marker and the stage it is tagged with. get_video shows only the newest few, shortened; read this when people may have left instructions earlier in the thread.",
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

export const videoTools = [listWorkspaces, listVideos, getVideo, createVideoTool, updateIdeaTool, moveVideoTool, addCommentTool, listCommentsTool];
