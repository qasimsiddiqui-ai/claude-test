// Stops and step notes. Claude can ask for approval at a stop and read the
// answer (get_video), but there is no tool that approves (ADR-0006).

import { z } from "zod";
import { STEP_LABELS, StepSchema } from "@studio/contracts";
import { requestApproval } from "../../core/approvals";
import { listStepNotes, saveStepNote, StepNoteInputSchema, type StepNoteView } from "../../core/notes";
import type { ApprovalView } from "../../core/views";
import { clip, issuesMarkdown } from "../refs";
import { fail, issuesJson, ok } from "../results";
import { READ_ONLY, WRITE, defineTool, videoArg, workspaceArg } from "./common";

export function approvalLine(a: ApprovalView): string {
  if (a.valid) return `approved by ${a.decidedBy ?? "someone"} at ${a.decidedAt}${a.decisionNote ? `: "${a.decisionNote}"` : ""}`;
  if (a.decision === "changes_requested") return `changes requested by ${a.decidedBy ?? "someone"} at ${a.decidedAt}: "${a.decisionNote ?? ""}". Make the changes, then request_approval again.`;
  if (a.outdated) return `was approved by ${a.decidedBy ?? "someone"}, but the video changed since; it needs approval again`;
  if (a.requested) return `requested by ${a.requestedBy ?? "someone"} at ${a.requestedAt}${a.requestNote ? ` ("${clip(a.requestNote, 200)}")` : ""}; waiting for an owner or admin`;
  return "not requested";
}

/** A step note as markdown, in full. */
export function noteMarkdown(n: StepNoteView): string {
  const who = `${n.author ?? "someone"}${n.viaClaude ? " via Claude" : ""}${n.client ? ` in ${n.client}` : ""}${n.model ? ` (${n.model})` : ""}`;
  const out = [`### ${STEP_LABELS[n.step]}: ${who}, ${n.createdAt}`];
  if (n.summary) out.push(n.summary);
  if (n.sources.length) out.push(`Sources used:\n${n.sources.map((s) => `- ${[s.title, s.url].filter(Boolean).join(": ")}${s.note ? ` (${s.note})` : ""}`).join("\n")}`);
  if (n.decisions.length) out.push(`Decisions:\n${n.decisions.map((d) => `- ${d}`).join("\n")}`);
  if (n.leftOut.length) out.push(`Left out:\n${n.leftOut.map((d) => `- ${d}`).join("\n")}`);
  if (n.nextStep) out.push(`For the next step: ${n.nextStep}`);
  return out.join("\n");
}

export const requestApprovalTool = defineTool({
  name: "request_approval",
  title: "Request approval",
  description:
    "Ask an owner or admin to approve the stop the video waits at (Script or Preview). The stop's check must pass first; if it does not, nothing is asked and you get what is missing. Approval itself is given only by a person in the web app: there is no tool that approves. At Script they confirm or change the voice, music and effects you recommended. Read the outcome later with get_video (approved, or changes requested with a note, by whom).",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    note: z.string().max(2000).optional().describe("What the approver should look at, e.g. what you were unsure of."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await requestApproval(ctx, video.id, { note: args.note });
    const res = r.result;
    const stop = STEP_LABELS[res.stop];
    if (res.requested) {
      return ok(`Asked for approval at the ${stop} stop of #${video.number}. An owner or admin approves it in the web app (${session.appUrl()}/videos/${video.number}); check with get_video. Do not wait in a loop: end your turn or do other work.`, {
        requested: true,
        stop: res.stop,
      });
    }
    if (res.alreadyApproved) return ok(`The ${stop} stop of #${video.number} is already approved; move_video to go on.`, { requested: false, alreadyApproved: true, stop: res.stop });
    return fail(`Not asked: the ${stop} check does not pass yet.\n\n${issuesMarkdown(res.issues)}`, { requested: false, stop: res.stop, issues: issuesJson(res.issues) });
  },
});

export const saveStepNoteTool = defineTool({
  name: "save_step_note",
  title: "Save step note",
  description:
    "Save the note for a step you did, so whoever does the next step (another Claude session, a person, a later automatic runner) can continue: a short summary, the sources used, the decisions taken with their reasons, what you deliberately left out and why, notes for the next step, and the client and model you are. Notes are kept, never overwritten; get_video shows the latest per step. save_research and save_script also take a `note`; use this for the other steps.",
  input: StepNoteInputSchema.extend({ workspace: workspaceArg, video: videoArg }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const note = StepNoteInputSchema.parse(Object.fromEntries(Object.entries(args).filter(([k]) => k !== "workspace" && k !== "video")));
    const row = await saveStepNote(ctx, video.id, note);
    return ok(`Saved the ${STEP_LABELS[note.step]} step note on #${video.number}.`, { noteId: row.id, step: note.step });
  },
});

export const listStepNotesTool = defineTool({
  name: "list_step_notes",
  title: "List step notes",
  description: "Every step note of a video in full, oldest first, optionally for one step. get_video shows only the latest per step.",
  input: z.object({ workspace: workspaceArg, video: videoArg, step: StepSchema.optional().describe("Only this step's notes.") }),
  annotations: READ_ONLY,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const notes = await listStepNotes(ctx, video.id, args.step);
    if (notes.length === 0) return ok(`No step notes on #${video.number}${args.step ? ` for ${STEP_LABELS[args.step]}` : ""} yet.`, { notes: [] });
    return ok(`${notes.length} step note(s) on #${video.number}, oldest first:\n\n${notes.map(noteMarkdown).join("\n\n")}`, { notes });
  },
});

export const stepTools = [requestApprovalTool, saveStepNoteTool, listStepNotesTool];
