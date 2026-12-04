// Research and script: the work Claude does on a video, each saved with its
// step note.

import { z } from "zod";
import { STEP_LABELS, STOPS, type Step } from "@studio/contracts";
import { imageRefs } from "@studio/formats";
import { estimateDurationSeconds, type VideoSpec } from "@studio/video-spec";
import type { Ctx } from "../../context";
import { StepNoteInputSchema } from "../../core/notes";
import { checkScript, checkStepExit, saveResearch, saveScript } from "../../core/pipeline";
import { SoundRecommendationSchema } from "../../core/sound";
import { isScriptAsset, stepIndex } from "../../core/state";
import { countIssues, issuesMarkdown, parseScriptArg, seconds } from "../refs";
import { failWithIssues, issuesJson, ok } from "../results";
import { WRITE_IDEMPOTENT, READ_ONLY, defineTool, videoArg, workspaceArg } from "./common";

const sourceSchema = z.object({
  fact: z.string().min(1).describe("The fact this source supports, as it will be stated in the video."),
  url: z.string().describe("Link to the page the fact comes from (http or https)."),
  title: z.string().optional().describe("Page or article title."),
  publisher: z.string().optional().describe("Who published it, e.g. \"Reuters\"."),
  publishedAt: z.string().optional().describe("Publication date, ISO format (YYYY-MM-DD) when known."),
});

const noteArg = StepNoteInputSchema.omit({ step: true })
  .optional()
  .describe("The step note for this step: summary, sources used, decisions with reasons, what you left out and why, notes for the next step, your client and model.");

export const saveResearchTool = defineTool({
  name: "save_research",
  title: "Save research",
  description:
    "Save the research for a video: a brief (markdown: the story, key facts, numbers, names with spelling, open questions) and its sources, one entry per fact with the URL it comes from. Replaces the previous brief and sources. Every fact the script states must be backed by a source here; use only facts you actually found in a source, never from memory. Set ready=true when the brief is complete enough to script from (needed to leave the Research step). Add a `note` (the Research step note) so the next session knows what you checked and what you left out.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    brief: z.string().min(1).describe("Research brief in markdown."),
    sources: z.array(sourceSchema).describe("One entry per fact, with its source URL."),
    ready: z.boolean().optional().describe("Mark the brief ready for scripting. Leave out to keep the current flag."),
    note: noteArg,
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const { video: saved, state } = await saveResearch(ctx, video.id, {
      brief: args.brief,
      sources: args.sources.map((s) => ({ ...s, title: s.title ?? null, publisher: s.publisher ?? null, publishedAt: s.publishedAt ?? null })),
      ready: args.ready,
      note: args.note,
    });
    const check = checkStepExit("research", state);
    const status = check.ok
      ? `Research is complete: the video can leave Research (move_video to "script").`
      : `Still needed to leave Research:\n${issuesMarkdown(check.issues)}`;
    return ok(`Saved the brief and ${args.sources.length} source(s) on #${saved.number}${args.note ? ", with the Research step note" : ""}. Brief ${saved.briefReady ? "is marked ready" : "is NOT marked ready"}.\n\n${status}\n\nNext: get_style if you have not, write the script, validate_script until clean, then save_script with your sound recommendation and the Script step note.`, {
      saved: true,
      sources: args.sources.length,
      briefReady: saved.briefReady,
      researchCheck: { ok: check.ok, issues: issuesJson(check.issues) },
    });
  },
});

const scriptArg = z
  .union([z.record(z.string(), z.unknown()), z.string()])
  .describe(
    "The script as a video spec JSON object for the video's style (see get_style). specVersion, format, meta.title, meta.width/height and scene/line ids may be left out: they are filled in.",
  );

async function imageReport(ctx: Ctx, videoId: string, spec: VideoSpec | undefined) {
  if (!spec) return { used: [] as string[], notUploaded: [] as string[] };
  const used = imageRefs(spec);
  const assets = await ctx.repo.assets.list(videoId);
  const have = new Set(assets.filter((a) => isScriptAsset(a.kind) && a.status === "ready").map((a) => a.id));
  return { used, notUploaded: used.filter((id) => !have.has(id)) };
}

function lengthLine(spec: VideoSpec | undefined) {
  if (!spec) return "";
  try {
    return `Estimated length at reading pace: ${seconds(estimateDurationSeconds(spec))}.`;
  } catch {
    return "";
  }
}

export const validateScriptTool = defineTool({
  name: "validate_script",
  title: "Validate script",
  description:
    "Check a script against the video's style and size without saving: schema, frame size, length range for the size, structure, subtitle rules. Returns every problem with its path (e.g. scenes[2].lines[0].text) so you can fix them all and validate again. Repeat until there are no errors, then save_script. Also lists assets the script references that are not uploaded yet.",
  input: z.object({ workspace: workspaceArg, video: videoArg, script: scriptArg }),
  annotations: READ_ONLY,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const result = checkScript(video, parseScriptArg(args.script));
    const c = countIssues(result.issues);
    const imgs = await imageReport(ctx, video.id, result.spec);
    const imgLine = imgs.notUploaded.length
      ? `\nAssets referenced but not uploaded yet (add images with add_image, style objects with upload_asset, before the Assets step): ${imgs.notUploaded.map((i) => `asset:${i}`).join(", ")}.`
      : "";
    const structured = { ok: result.ok, errors: c.errors, warnings: c.warnings, issues: issuesJson(result.issues), assetsNotUploaded: imgs.notUploaded.map((i) => `asset:${i}`) };
    if (!result.ok) return failWithIssues(`The script has ${c.errors} error(s) and ${c.warnings} warning(s). Fix them and validate again.`, result.issues, structured);
    return ok(
      `The script is valid for ${video.styleId} v${video.styleVersion} at ${video.size}${c.warnings ? ` with ${c.warnings} warning(s)` : ""}. ${lengthLine(result.spec)}${c.warnings ? `\n\n${issuesMarkdown(result.issues)}` : ""}${imgLine}\n\nNext: save_script.`,
      structured,
    );
  },
});

export const saveScriptTool = defineTool({
  name: "save_script",
  title: "Save script",
  description:
    "Save the script (video spec) on a video, with your sound recommendation and the Script step note. The script is validated first: with errors nothing is saved and you get the issue list with paths. allowErrors=true saves a draft that breaks the style's rules (never one that breaks the schema), for a person to finish. `sound` recommends the voice (one from list_voices, or null for no narration), the music and the effects, each with a one-line reason; the reasons go into the Script step note, the voice becomes the video's voice (its clips go out of date if it changed), and an owner or admin confirms or changes them at the Script stop. Music and effects are recommendations only for now. Saving a new script makes older voice clips and renders out of date for the lines that changed; nothing is deleted. Then request_approval: Script is a stop.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    script: scriptArg,
    allowErrors: z.boolean().optional().describe("Save even with rule errors (as a draft). Default false."),
    sound: SoundRecommendationSchema.optional().describe("Recommended voice, music and effects, each with a one-line reason. Start from the style's defaults (get_style)."),
    note: noteArg,
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await saveScript(ctx, video.id, parseScriptArg(args.script), { allowErrors: args.allowErrors, sound: args.sound, note: args.note });
    const c = countIssues(r.issues);
    if (!r.saved) {
      return failWithIssues(`Not saved: the script has ${c.errors} error(s). Fix them (validate_script to check) and save again.`, r.issues, {
        saved: false,
        errors: c.errors,
        warnings: c.warnings,
      });
    }
    const fresh = r.video;
    const state = r.state;
    const imgs = await imageReport(ctx, video.id, state.spec ?? undefined);
    const scriptCheck = checkStepExit("script", state);
    const step = fresh.step as Step;
    const lines = [
      `Saved the script on #${fresh.number} (${c.errors} error(s), ${c.warnings} warning(s)). ${lengthLine(state.spec ?? undefined)} The video is in ${STEP_LABELS[step]} (${fresh.stepStatus}).`,
    ];
    if (r.issues.length) lines.push(issuesMarkdown(r.issues));
    if (args.sound) lines.push(`Sound recommendation saved${state.voice ? `; voice \`${state.voice.provider}/${state.voice.voiceId}\`` : "; no narration"}.`);
    for (const w of r.soundWarnings) lines.push(`Note: ${w}`);
    // A stop the video already passed no longer holds once the script changes: say so, and what happens next.
    const reopened = STOPS.filter((stop) => state.approvals[stop].outdated && stepIndex(step) > stepIndex(stop));
    for (const stop of reopened)
      lines.push(
        `The ${STEP_LABELS[stop]} stop was approved for the previous script; this change means it needs approval again. The video stays in ${STEP_LABELS[step]}; to have the change approved, move it back to ${STEP_LABELS[stop]} (move_video) and request_approval there, or tell the owner what changed when you request approval at the next stop.`,
      );
    if (imgs.notUploaded.length) lines.push(`Assets still to add (images: add_image with licence and author; style objects: upload_asset): ${imgs.notUploaded.map((i) => `asset:${i}`).join(", ")}.`);
    lines.push(
      scriptCheck.ok
        ? step === "script"
          ? "Next: queue_job stills and look at them with get_stills, then request_approval: Script is a stop, and an owner or admin approves it in the web app."
          : "Next: queue_job stills and look at them with get_stills."
        : "The Script check still fails, so the video cannot leave Script yet.",
    );
    return ok(lines.join("\n\n"), {
      saved: true,
      errors: c.errors,
      warnings: c.warnings,
      issues: issuesJson(r.issues),
      assetsNotUploaded: imgs.notUploaded.map((i) => `asset:${i}`),
      soundWarnings: r.soundWarnings,
      step,
      status: fresh.stepStatus,
      approvalsReopened: reopened,
    });
  },
});

export const scriptTools = [saveResearchTool, validateScriptTool, saveScriptTool];

