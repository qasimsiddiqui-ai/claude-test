// The pipeline: creating videos, saving each step's work, and moving videos
// between steps. The web UI, the MCP tools and the API all call these
// functions, so the rules are the same everywhere. Every command goes through
// changeVideo (./change.ts), which keeps the stored step status in sync.

import { STEPS, STEP_LABELS, isStop, type Step } from "@studio/contracts";
import { getStyle, listStyles, sizeList, styleSize, validateSpec } from "@studio/styles";
import { ensureIds, isSize, LANGUAGES, SIZE_DIMENSIONS, SIZES, type Issue, type Size, type VideoSpec, type Voice } from "@studio/video-spec";
import type { VideoRow } from "@studio/db";
import type { Ctx } from "../context";
import { changeVideo, getVideoOrThrow, NotFoundError, type Change, type VideoPatch } from "./change";
import { InputError } from "./media";
import { addNote, type StepNoteInput } from "./notes";
import { queueJob } from "./jobs";
import { SILENT_VOICE, parseSound, voiceKey, workspaceVoices, type SoundPick, type SoundRecommendation, type VideoSound } from "./sound";
import { takeLibraryItem } from "./library";
import { enabledStyleIds, loadVideoState, stepIndex, type VideoState } from "./state";
import { startRule } from "./styles";
import { checkStepExit, isApproved, isSkipped, nextStep, renderFileChecks } from "./steps";
import { recordApprovalRequest } from "./approvals";

export { NotFoundError, getVideoOrThrow };
export { checkStepExit, deriveStepStatus, allStepChecks, type StepCheck } from "./steps";

// ---------------------------------------------------------------------------
// Create and edit

export type CreateVideoInput = { title: string; styleId: string; size?: string; language?: string; angle?: string | null };

function parseSize(size: string | undefined): Size {
  const s = size ?? "9:16";
  if (!isSize(s)) throw new InputError(`"${s}" is not a size. Sizes: ${SIZES.join(", ")}.`);
  return s;
}

function parseLanguage(language: string | undefined): string {
  const l = language ?? "en";
  if (!(LANGUAGES as readonly string[]).includes(l)) throw new InputError(`Narration is English only for now: use "en", not "${l}".`);
  return l;
}

/** A style a new video may use, by id (startRule: draft styles only for pilots, made by an owner or admin). */
async function pickStyle(ctx: Ctx, styleId: string) {
  const style = listStyles().find((s) => s.id === styleId);
  if (!style) throw new InputError(`There is no style "${styleId}". Styles: ${listStyles().map((s) => s.id).join(", ")}.`);
  const rule = startRule(style, await enabledStyleIds(ctx), ctx.role);
  if (!rule.ok) throw new InputError(rule.reason);
  return style;
}

export async function createVideo(ctx: Ctx, input: CreateVideoInput) {
  const title = input.title.trim();
  if (!title) throw new InputError("Title is required.");
  const style = await pickStyle(ctx, input.styleId);
  const size = parseSize(input.size);
  if (!styleSize(style, size)) throw new InputError(`${style.name} draws only ${sizeList(style)}, not ${size}.`);
  const language = parseLanguage(input.language);
  const video = await ctx.repo.videos.create({
    title,
    angle: input.angle?.trim() || null,
    styleId: style.id,
    styleVersion: style.version,
    size,
    language,
    pilot: style.status === "draft",
    step: "idea",
    stepStatus: "todo",
    createdBy: ctx.userId,
  });
  await ctx.repo.steps.upsert(video.id, "idea", { status: "todo", startedAt: new Date() });
  const { video: fresh } = await changeVideo(ctx, video.id, () => ({
    events: [{ type: "video.created", data: { title, style: style.id, styleVersion: style.version, size, language } }],
  }));
  return fresh;
}

export async function updateIdea(
  ctx: Ctx,
  videoId: string,
  patch: { title?: string; angle?: string | null; styleId?: string; size?: string; language?: string; assigneeId?: string | null },
) {
  const { video } = await changeVideo(ctx, videoId, async (s) => {
    const video = s.video;
    const update: VideoPatch = {};
    if (patch.title !== undefined) {
      if (!patch.title.trim()) throw new InputError("Title cannot be empty.");
      update.title = patch.title.trim();
    }
    if (patch.angle !== undefined) update.angle = patch.angle?.trim() || null;
    if (patch.assigneeId !== undefined) {
      if (patch.assigneeId && !(await ctx.repo.members.roleOf(patch.assigneeId))) throw new InputError("That person is not in this workspace.");
      update.assigneeId = patch.assigneeId;
    }
    if (patch.language !== undefined) update.language = parseLanguage(patch.language);
    let style = s.style;
    if (patch.styleId && patch.styleId !== video.styleId) {
      if (video.spec) throw new InputError("The style cannot change once a script exists. Create a new video instead.");
      style = await pickStyle(ctx, patch.styleId);
      update.styleId = style.id;
      update.styleVersion = style.version;
      update.pilot = style.status === "draft";
    }
    if (patch.size !== undefined && patch.size !== video.size) {
      if (video.spec) throw new InputError("The size cannot change once a script exists: the script is laid out for its size.");
      update.size = parseSize(patch.size);
    }
    const size = (update.size ?? video.size) as Size;
    if ((update.styleId || update.size) && style && !styleSize(style, size)) throw new InputError(`${style.name} draws only ${sizeList(style)}, not ${size}.`);
    return { patch: update, events: [{ type: "video.updated", data: { fields: Object.keys(update) } }] };
  });
  return video;
}

export type SourceInput = { fact: string; url: string; title?: string | null; publisher?: string | null; publishedAt?: string | null };

/**
 * Size limits on what a video stores, well inside D1's 2 MB per row and value
 * (PLAN.md section 15). A brief and its sources are research, not a book; a
 * script of 1 MB is far beyond the longest video any style draws (a 12-minute
 * 16:9 Paper script is about 60 KB).
 */
export const LIMITS = {
  briefChars: 100_000,
  sources: 300,
  sourceFieldChars: 2_000,
  specBytes: 1_000_000,
} as const;

export async function saveResearch(
  ctx: Ctx,
  videoId: string,
  input: { brief: string; sources: SourceInput[]; ready?: boolean; note?: Omit<StepNoteInput, "step"> },
) {
  if (input.brief.length > LIMITS.briefChars) throw new InputError(`The brief is ${input.brief.length} characters; keep it under ${LIMITS.briefChars}.`);
  if (input.sources.length > LIMITS.sources) throw new InputError(`${input.sources.length} sources; at most ${LIMITS.sources} (one per fact the video states).`);
  const r = await changeVideo(ctx, videoId, async (s) => {
    for (const src of input.sources) {
      if (!src.fact.trim()) throw new InputError("Every source needs the fact it supports.");
      for (const v of [src.fact, src.url, src.title, src.publisher, src.publishedAt]) {
        if (v && v.length > LIMITS.sourceFieldChars) throw new InputError(`A source field is ${v.length} characters; keep each under ${LIMITS.sourceFieldChars} ("${v.slice(0, 60)}…").`);
      }
      try {
        const u = new URL(src.url);
        if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
      } catch {
        throw new InputError(`"${src.url}" is not a valid link.`);
      }
    }
    await ctx.repo.sources.replace(s.video.id, input.sources, ctx.userId);
    if (input.note) await addNote(ctx, s.video.id, { ...input.note, step: "research" });
    return {
      patch: { brief: input.brief, briefReady: input.ready ?? s.video.briefReady },
      events: [{ type: "research.saved", data: { sources: input.sources.length, ready: input.ready } }],
    };
  });
  return r;
}

/** Validate a script against the video's style and size without saving. */
export function checkScript(video: Pick<VideoRow, "styleId" | "styleVersion" | "title" | "size">, input: unknown) {
  const spec = withEnvelope(video, input);
  return validateSpec(spec, isSize(video.size) ? { size: video.size } : {});
}

/** Fill in the envelope fields Claude or the editor may leave out (style, title, frame size), and stable ids. */
function withEnvelope(video: Pick<VideoRow, "styleId" | "styleVersion" | "title" | "size">, input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const s = { ...(input as Record<string, unknown>) };
  s.specVersion ??= 1;
  s.format ??= { id: video.styleId, version: video.styleVersion };
  const meta = (s.meta && typeof s.meta === "object" ? { ...(s.meta as Record<string, unknown>) } : {}) as Record<string, unknown>;
  meta.title ??= video.title;
  if (isSize(video.size) && meta.width === undefined && meta.height === undefined) {
    meta.width = SIZE_DIMENSIONS[video.size].width;
    meta.height = SIZE_DIMENSIONS[video.size].height;
  }
  s.meta = meta;
  try {
    return ensureIds(s as VideoSpec);
  } catch {
    return s;
  }
}

export type SaveScriptOptions = {
  allowErrors?: boolean;
  /** Claude's recommended voice, music and effects, each with a one-line reason (kept in the Script step note). */
  sound?: SoundRecommendation;
  note?: Omit<StepNoteInput, "step">;
};

export async function saveScript(ctx: Ctx, videoId: string, input: unknown, opts: SaveScriptOptions = {}) {
  const r = await changeVideo(ctx, videoId, async (s): Promise<Change<{ saved: boolean; issues: Issue[]; soundWarnings: string[] }>> => {
    const video = s.video;
    const spec = withEnvelope(video, input) as VideoSpec;
    const ref = spec?.format;
    if (ref && (ref.id !== video.styleId || ref.version !== video.styleVersion)) {
      throw new InputError(`This video uses style ${video.styleId} v${video.styleVersion}; the script says ${ref.id} v${ref.version}.`);
    }
    const bytes = new TextEncoder().encode(JSON.stringify(spec ?? null)).byteLength;
    if (bytes > LIMITS.specBytes) {
      const issue: Issue = { severity: "error", code: "script.too_large", message: `The script is ${Math.round(bytes / 1000)} KB; at most ${LIMITS.specBytes / 1000} KB is stored. Put tables in data assets, not inline rows.` };
      return { result: { saved: false, issues: [issue], soundWarnings: [] } };
    }
    const result = validateSpec(spec, isSize(video.size) ? { size: video.size } : {});
    const errors = result.issues.filter((i) => i.severity === "error");
    // Structurally invalid specs are never stored; rule violations are stored as drafts when allowed.
    const structural = errors.some((i) => i.code.startsWith("schema.") || i.code === "style.unknown");
    if (structural || (errors.length > 0 && !opts.allowErrors)) return { result: { saved: false, issues: result.issues, soundWarnings: [] } };

    const patch: VideoPatch = { spec: result.spec ?? spec, specUpdatedAt: new Date() };
    const events: { type: string; data?: unknown }[] = [{ type: "script.saved", data: { errors: errors.length, warnings: result.issues.length - errors.length } }];
    let soundWarnings: string[] = [];
    let soundDecisions: string[] = [];
    if (opts.sound) {
      const applied = await applySound(ctx, s, opts.sound);
      Object.assign(patch, applied.patch);
      events.push(...applied.events);
      soundWarnings = applied.warnings;
      soundDecisions = applied.decisions;
    }
    if (opts.note || soundDecisions.length) {
      await addNote(ctx, video.id, { ...opts.note, step: "script", decisions: [...soundDecisions, ...(opts.note?.decisions ?? [])] });
    }
    return { patch, events, result: { saved: true, issues: result.issues, soundWarnings } };
  });
  return { ...r.result, video: r.video, state: r.state, checks: r.checks };
}

/**
 * Store a sound recommendation: the voice becomes the video's voice (its clips
 * go out of date if it changed), music and effects are kept as recommendations.
 * Returns the one-line reasons as step-note decisions.
 */
async function applySound(ctx: Ctx, s: VideoState, rec: SoundRecommendation) {
  const patch: VideoPatch = {};
  const events: { type: string; data?: unknown }[] = [];
  const warnings: string[] = [];
  const decisions: string[] = [];
  const prev = s.sound;
  const next: VideoSound = {
    voiceReason: prev?.voiceReason ?? null,
    music: prev?.music ?? null,
    effects: prev?.effects ?? [],
    recommendedBy: { actorKind: ctx.actor.kind, userId: ctx.userId, at: new Date().toISOString() },
    confirmedBy: null,
  };
  if (rec.voice !== undefined) {
    let voice: Voice | null = null;
    if (rec.voice === null) {
      patch.voice = SILENT_VOICE;
      next.voiceReason = null;
      decisions.push("Voice: no narration.");
    } else {
      voice = { provider: rec.voice.provider, voiceId: rec.voice.voiceId };
      warnings.push(...(await checkVoiceAvailable(ctx, voice)));
      patch.voice = voice;
      next.voiceReason = rec.voice.reason;
      decisions.push(`Voice ${voiceKey(voice)}: ${rec.voice.reason}`);
    }
    if (voiceKey(s.voice) !== voiceKey(voice)) {
      events.push({ type: "voice.changed", data: { from: s.voice, to: voice, clipsOutOfDate: s.lines.filter((l) => l.fresh).length } });
    }
  }
  if (rec.music !== undefined) {
    next.music = rec.music ? await resolveSoundPick(ctx, s.video, rec.music) : null;
    decisions.push(next.music ? `Music ${describePick(next.music)}: ${next.music.reason}` : "Music: none.");
  }
  if (rec.effects !== undefined) {
    next.effects = [];
    for (const e of rec.effects) next.effects.push(await resolveSoundPick(ctx, s.video, e));
    for (const e of next.effects) decisions.push(`Effect ${describePick(e)}: ${e.reason}`);
  }
  patch.sound = next;
  events.push({ type: "sound.recommended", data: { voice: patch.voice ?? null, music: next.music, effects: next.effects.length } });
  return { patch, events, warnings, decisions };
}

const describePick = (p: SoundPick) =>
  [p.name ? `"${p.name}"` : "", p.library ?? p.ref ?? "", p.tags?.length ? `[${p.tags.join(", ")}]` : "", p.description ?? ""].filter(Boolean).join(" ") || "(untagged)";

/**
 * A pick that names a sound: a Library sound becomes the video's own asset
 * (takeLibraryItem), so removing it from the Library later changes nothing; an
 * asset must be this video's audio file or sound recipe.
 */
async function resolveSoundPick(ctx: Ctx, video: VideoRow, pick: SoundPick): Promise<SoundPick> {
  if (!pick.ref) return pick;
  if (pick.ref.startsWith("library:")) {
    if (!pick.ref.startsWith("library:snd_")) throw new InputError(`${pick.ref} is not a Library sound. Sounds: list_library with section "sounds".`);
    const { asset } = await takeLibraryItem(ctx, video, pick.ref);
    return { ...pick, ref: `asset:${asset.id}`, library: pick.ref, name: asset.label ?? undefined, assetKind: asset.kind };
  }
  const id = pick.ref.slice("asset:".length);
  const asset = await ctx.repo.assets.get(id);
  if (!asset || asset.videoId !== video.id) throw new InputError(`${pick.ref} is not an asset of #${video.number}.`);
  if (asset.kind !== "sound" && asset.kind !== "sound_recipe") throw new InputError(`${pick.ref} is a ${asset.kind}; music and effects name an audio file (kind "sound") or a sound recipe.`);
  if (asset.status !== "ready") throw new InputError(`${pick.ref} has not finished uploading.`);
  const fromLibrary = (asset.meta as { library?: { id: string } } | null)?.library?.id;
  return { ...pick, ...(fromLibrary ? { library: `library:${fromLibrary}` } : {}), name: asset.label ?? undefined, assetKind: asset.kind };
}

/** Refuse a voice no worker of the workspace has reported; warn when no worker has reported any. */
async function checkVoiceAvailable(ctx: Ctx, voice: Voice): Promise<string[]> {
  const voices = await workspaceVoices(ctx);
  if (voices.length === 0) return ["No worker has reported its voices yet, so the voice could not be checked."];
  const match = voices.find((v) => v.provider === voice.provider && v.id === voice.voiceId);
  if (!match) {
    throw new InputError(
      `No worker of this workspace has the voice ${voiceKey(voice)}. Voices: ${voices.map((v) => `${v.provider}/${v.id}${v.online ? "" : " (offline)"}`).join(", ")}.`,
    );
  }
  return match.online ? [] : [`The worker with ${voiceKey(voice)} is offline; voice clips wait until it is back.`];
}

/**
 * The video's own voice: a voice, "none" for no narration, or null for the
 * style's default. Changing it marks every clip out of date (nothing is deleted).
 */
export async function setVoice(ctx: Ctx, videoId: string, voice: { provider: string; voiceId: string; settings?: Record<string, string | number | boolean> } | "none" | null) {
  return changeVideo(ctx, videoId, async (s) => {
    const value = voice === "none" || voice?.provider === SILENT_VOICE.provider ? SILENT_VOICE : voice;
    if (value && value.provider !== SILENT_VOICE.provider) await checkVoiceAvailable(ctx, value);
    const outOfDate = s.lines.filter((l) => l.fresh).length;
    return {
      patch: { voice: value },
      events: [{ type: "voice.changed", data: { from: s.voice, to: value, clipsOutOfDate: outOfDate } }],
    };
  });
}

/** Music and effects as recommendations (the Library and mixing come in later milestones). */
export async function setSound(ctx: Ctx, videoId: string, rec: SoundRecommendation) {
  return changeVideo(ctx, videoId, async (s) => {
    const applied = await applySound(ctx, s, rec);
    return { patch: applied.patch, events: applied.events, result: { warnings: applied.warnings, decisions: applied.decisions } };
  });
}

/** A note on the video; `step` tags the step it is about (the tab it was written on). */
export async function addComment(ctx: Ctx, videoId: string, body: string, step?: Step | null) {
  const video = await getVideoOrThrow(ctx, videoId);
  if (!body.trim()) throw new InputError("Comment is empty.");
  const c = await ctx.repo.comments.add({ videoId: video.id, authorId: ctx.userId, body: body.trim(), viaClaude: ctx.actor.kind === "claude", step: step ?? null });
  await ctx.repo.events.add(ctx.actor, "comment.added", { commentId: c.id, step: step ?? null }, video.id);
  return c;
}

/** Caption and hashtags shown with the final MP4. */
export async function updateFinal(ctx: Ctx, videoId: string, patch: { caption?: string | null; hashtags?: string | null }) {
  return changeVideo(ctx, videoId, (s) => ({
    patch: {
      caption: patch.caption !== undefined ? patch.caption : s.video.caption,
      hashtags: patch.hashtags !== undefined ? patch.hashtags : s.video.hashtags,
    },
    events: [{ type: "final.updated", data: { fields: Object.keys(patch) } }],
  }));
}

// ---------------------------------------------------------------------------
// Moving between steps

export type MoveResult =
  | { moved: true; video: VideoRow; queued: string[]; skipped: Step[] }
  | {
      moved: false;
      blockedAt: Step;
      issues: Issue[];
      /** Blocked only because a stop waits for an owner or admin. */
      waitingForApproval: boolean;
      /** Approval is asked for at that stop (by this move or earlier). False when the video is not at the stop yet. */
      approvalRequested: boolean;
    };

/**
 * Move a video. Forward runs the exit check of every step it leaves; at a stop
 * it also needs a valid approval (otherwise approval is requested and the video
 * stays). Steps the video skips are passed over. Entering Voice, Preview or
 * Render queues their jobs; a video whose final render passes its file checks
 * moves on to Final by itself. Backward is always allowed and deletes nothing.
 */
export async function moveVideo(ctx: Ctx, videoId: string, to: Step, opts: { position?: number } = {}): Promise<MoveResult> {
  const video = await getVideoOrThrow(ctx, videoId);
  const state = await loadVideoState(ctx, video);
  const from = state.step;
  const fromIdx = stepIndex(from);
  if (stepIndex(to) < 0) throw new InputError(`Unknown step "${to}". Steps: ${STEPS.join(", ")}.`);

  let target = to;
  const passed: Step[] = [];
  if (stepIndex(to) > fromIdx) {
    for (let i = fromIdx; i < stepIndex(to); i++) {
      const step = STEPS[i]!;
      const check = checkStepExit(step, state);
      if (!check.ok) {
        await ctx.repo.events.add(ctx.actor, "video.move_blocked", { from, to, at: step, issues: check.issues.length }, video.id);
        return { moved: false, blockedAt: step, issues: check.issues, waitingForApproval: false, approvalRequested: false };
      }
      if (isStop(step) && !isApproved(step, state)) {
        // Moving on asks for approval when nobody has yet; an earlier request (and its note) or a decision stays.
        const atStop = step === from;
        if (atStop && !state.approvals[step].requestedAt) await recordApprovalRequest(ctx, video.id, step, null);
        await ctx.repo.events.add(ctx.actor, "video.move_blocked", { from, to, at: step, waitingForApproval: true }, video.id);
        const where = atStop ? "" : ` Move the video to ${STEP_LABELS[step]} first; it waits there.`;
        return {
          moved: false,
          blockedAt: step,
          waitingForApproval: true,
          approvalRequested: atStop,
          issues: [{ severity: "error", code: "stop.approval", message: `${STEP_LABELS[step]} is a stop: an owner or admin approves it in the web app before the video moves on.${where}` }],
        };
      }
      if (i > fromIdx && isSkipped(step, state)) passed.push(step);
    }
    // Land on a step the video needs.
    while (isSkipped(target, state)) {
      const n = nextStep(target, state);
      if (!n) break;
      passed.push(target);
      target = n;
    }
  }

  const forward = stepIndex(target) > fromIdx;
  const now = new Date();
  const moved = await changeVideo(ctx, video.id, async (s) => {
    if (from === target) return { patch: opts.position !== undefined ? { position: opts.position } : {} };
    await ctx.repo.steps.upsert(video.id, from, { finishedAt: now, ...(forward ? { status: isSkipped(from, s) ? "skipped" : "done" } : {}) });
    for (const p of passed) await ctx.repo.steps.upsert(video.id, p, { status: "skipped", startedAt: now, finishedAt: now });
    await ctx.repo.steps.upsert(video.id, target, { startedAt: now, finishedAt: target === "final" ? now : null });
    const patch: VideoPatch = { step: target, position: opts.position ?? video.position, stepEnteredAt: now };
    if (target === "final") {
      patch.finishedAt = now;
      patch.finalAssetId = s.latestFinal?.id ?? video.finalAssetId;
    } else if (from === "final") patch.finishedAt = null;
    return { patch, events: [{ type: "video.moved", data: { from, to: target, skipped: passed } }] };
  });

  // Entering Voice, Preview or Render starts the work on a worker.
  const queued: string[] = [];
  if (forward) {
    const s = moved.state;
    const q = async (type: "tts" | "stills" | "render", params: { quality?: "draft" | "final" } = {}) => {
      const r = await queueJob(ctx, video.id, type, params);
      if (r.job) queued.push(r.job.id);
    };
    if (target === "voice" && !s.audioComplete) await q("tts");
    if (target === "preview") {
      if (!s.stillsFresh) await q("stills");
      if (!s.draftFresh) await q("render", { quality: "draft" });
    }
    if (target === "render" && !s.finalFresh) await q("render", { quality: "final" });
  }
  const after = await reachFinalIfRendered(ctx, video.id);
  return { moved: true, video: after ?? (await getVideoOrThrow(ctx, video.id)), queued, skipped: passed };
}

/** Final is reached by itself: a video in Render whose final render passes its file checks moves on. */
export async function reachFinalIfRendered(ctx: Ctx, videoId: string): Promise<VideoRow | null> {
  const video = await getVideoOrThrow(ctx, videoId);
  if (video.step !== "render") return null;
  const state = await loadVideoState(ctx, video);
  if (state.jobs.active.length || renderFileChecks(state).some((i) => i.severity === "error")) return null;
  const r = await moveVideo({ ...ctx, actor: { kind: "system", userId: ctx.userId } }, video.id, "final");
  return r.moved ? r.video : null;
}

/** Reorder inside a column without a step change. */
export async function reorderVideo(ctx: Ctx, videoId: string, position: number) {
  await changeVideo(ctx, videoId, () => ({ patch: { position } }));
}

export async function archiveVideo(ctx: Ctx, videoId: string) {
  await changeVideo(ctx, videoId, () => ({ patch: { archivedAt: new Date() }, events: [{ type: "video.archived" }] }));
}

/** Every step's check at once, for the video page and MCP. */
export async function stepChecks(ctx: Ctx, video: VideoRow) {
  const state = await loadVideoState(ctx, video);
  return { state, checks: STEPS.map((st) => checkStepExit(st, state)) };
}

export { STEP_LABELS, getStyle, parseSound };
