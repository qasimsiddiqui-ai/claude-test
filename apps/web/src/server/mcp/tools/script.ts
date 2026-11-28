// Research and script: the work Claude does on a ticket.

import { z } from "zod";
import { STAGE_LABELS, type Stage } from "@studio/contracts";
import { imageRefs } from "@studio/formats";
import { estimateDurationSeconds, type VideoSpec } from "@studio/video-spec";
import type { Ctx } from "../../context";
import { checkScript, checkStageExit, saveResearch, saveScript } from "../../core/pipeline";
import { loadVideoState } from "../../core/state";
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

export const saveResearchTool = defineTool({
  name: "save_research",
  title: "Save research",
  description:
    "Save the research for a video: a brief (markdown: the story, key facts, numbers, names with spelling, open questions) and its sources, one entry per fact with the URL it comes from. Replaces the previous brief and sources. Every fact the script states must be backed by a source here; use only facts you actually found in a source, never from memory. Set ready=true when the brief is complete enough to script from (needed to leave the Research stage).",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    brief: z.string().min(1).describe("Research brief in markdown."),
    sources: z.array(sourceSchema).describe("One entry per fact, with its source URL."),
    ready: z.boolean().optional().describe("Mark the brief ready for scripting. Leave out to keep the current flag."),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const saved = await saveResearch(ctx, video.id, {
      brief: args.brief,
      sources: args.sources.map((s) => ({ ...s, title: s.title ?? null, publisher: s.publisher ?? null, publishedAt: s.publishedAt ?? null })),
      ready: args.ready,
    });
    const state = await loadVideoState(ctx, saved);
    const check = checkStageExit("research", state);
    const status = check.ok
      ? `Research is complete: the card can leave Research (move_video to "script" once a script is saved, or straight on).`
      : `Still needed to leave Research:\n${issuesMarkdown(check.issues)}`;
    return ok(`Saved the brief and ${args.sources.length} source(s) on #${saved.number}. Brief ${saved.briefReady ? "is marked ready" : "is NOT marked ready"}.\n\n${status}\n\nNext: get_format if you have not, write the script, validate_script until clean, then save_script.`, {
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
    "The script as a video spec JSON object for the video's format (see get_format). specVersion, format, meta.title and scene/line ids may be left out: they are filled in.",
  );

async function imageReport(ctx: Ctx, videoId: string, spec: VideoSpec | undefined) {
  if (!spec) return { used: [] as string[], notUploaded: [] as string[] };
  const used = imageRefs(spec);
  const assets = await ctx.repo.assets.list(videoId);
  const have = new Set(assets.filter((a) => a.kind === "image" && a.status === "ready").map((a) => a.id));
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
    "Check a script against the video's format without saving: schema, length range, structure, subtitle rules. Returns every problem with its path (e.g. scenes[2].lines[0].text) so you can fix them all and validate again. Repeat until there are no errors, then save_script. Also lists images the script references that are not uploaded yet.",
  input: z.object({ workspace: workspaceArg, video: videoArg, script: scriptArg }),
  annotations: READ_ONLY,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const result = checkScript(video, parseScriptArg(args.script));
    const c = countIssues(result.issues);
    const imgs = await imageReport(ctx, video.id, result.spec);
    const imgLine = imgs.notUploaded.length
      ? `\nImages referenced but not uploaded yet (add them with add_image before the Images stage): ${imgs.notUploaded.map((i) => `asset:${i}`).join(", ")}.`
      : "";
    const structured = { ok: result.ok, errors: c.errors, warnings: c.warnings, issues: issuesJson(result.issues), imagesNotUploaded: imgs.notUploaded.map((i) => `asset:${i}`) };
    if (!result.ok) return failWithIssues(`The script has ${c.errors} error(s) and ${c.warnings} warning(s). Fix them and validate again.`, result.issues, structured);
    return ok(
      `The script is valid for ${video.formatId} v${video.formatVersion}${c.warnings ? ` with ${c.warnings} warning(s)` : ""}. ${lengthLine(result.spec)}${c.warnings ? `\n\n${issuesMarkdown(result.issues)}` : ""}${imgLine}\n\nNext: save_script.`,
      structured,
    );
  },
});

export const saveScriptTool = defineTool({
  name: "save_script",
  title: "Save script",
  description:
    "Save the script (video spec) on a video. It is validated first: with errors nothing is saved and you get the issue list with paths. allowErrors=true saves a draft that breaks format rules (never one that breaks the schema), for a person to finish. Saving a new script makes older voice clips and renders out of date for the lines that changed; nothing is deleted.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    script: scriptArg,
    allowErrors: z.boolean().optional().describe("Save even with rule errors (as a draft). Default false."),
  }),
  annotations: WRITE_IDEMPOTENT,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await saveScript(ctx, video.id, parseScriptArg(args.script), { allowErrors: args.allowErrors });
    const c = countIssues(r.issues);
    if (!r.saved) {
      return failWithIssues(`Not saved: the script has ${c.errors} error(s). Fix them (validate_script to check) and save again.`, r.issues, {
        saved: false,
        errors: c.errors,
        warnings: c.warnings,
      });
    }
    const fresh = (await ctx.repo.videos.get(video.id))!;
    const state = await loadVideoState(ctx, fresh);
    const imgs = await imageReport(ctx, video.id, state.spec ?? undefined);
    const scriptCheck = checkStageExit("script", state);
    const stage = fresh.stage as Stage;
    const lines = [
      `Saved the script on #${fresh.number} (${c.errors} error(s), ${c.warnings} warning(s)). ${lengthLine(state.spec ?? undefined)} Card is in ${STAGE_LABELS[stage]} (${fresh.stageStatus}).`,
    ];
    if (r.issues.length) lines.push(issuesMarkdown(r.issues));
    if (imgs.notUploaded.length) lines.push(`Images still to add (add_image with licence and author): ${imgs.notUploaded.map((i) => `asset:${i}`).join(", ")}.`);
    lines.push(
      scriptCheck.ok
        ? "Next: add the images, move_video to \"images\" (it checks research and script), queue stills and look at them with get_stills."
        : "The Script check still fails, so the card cannot leave Script yet.",
    );
    return ok(lines.join("\n\n"), {
      saved: true,
      errors: c.errors,
      warnings: c.warnings,
      issues: issuesJson(r.issues),
      imagesNotUploaded: imgs.notUploaded.map((i) => `asset:${i}`),
      stage,
      status: fresh.stageStatus,
    });
  },
});

export const scriptTools = [saveResearchTool, validateScriptTool, saveScriptTool];

