// Step notes (docs/GLOSSARY.md): what a step saved alongside its output, so a
// different Claude session, a person or a later automatic runner can continue
// mid-way (ADR-0003). Append-only; readers take the latest per step.

import { z } from "zod";
import { STEPS, StepSchema, type Step } from "@studio/contracts";
import type { StepNoteRow } from "@studio/db";
import type { Ctx } from "../context";
import { getVideoOrThrow } from "./change";
import { InputError } from "./media";

const line = z.string().trim().min(1).max(1000);

export const StepNoteSourceSchema = z.strictObject({
  title: z.string().trim().max(300).optional(),
  url: z.string().trim().max(2000).optional(),
  note: z.string().trim().max(500).optional().describe("What it was used for."),
});

export const StepNoteInputSchema = z.strictObject({
  step: StepSchema,
  summary: z.string().trim().max(4000).optional().describe("What the step produced, in a few sentences."),
  sources: z.array(StepNoteSourceSchema).max(100).optional().describe("Sources used: title, link and what each was used for."),
  decisions: z.array(line).max(50).optional().describe("Decisions taken, each with its reason (one line each)."),
  leftOut: z.array(line).max(50).optional().describe("What was deliberately left out, and why (one line each)."),
  nextStep: z.string().trim().max(4000).optional().describe("Notes for whoever does the next step."),
  client: z.string().trim().max(80).optional().describe('The client you run in, e.g. "claude.ai" or "Claude Code".'),
  model: z.string().trim().max(80).optional().describe('The model that did the step, e.g. "claude-opus-5-5".'),
});
export type StepNoteInput = z.input<typeof StepNoteInputSchema>;

/** Append a note (no checks on the video; callers have loaded it). */
export async function addNote(ctx: Ctx, videoId: string, input: StepNoteInput) {
  const n = StepNoteInputSchema.parse(input);
  const empty = !n.summary && !n.sources?.length && !n.decisions?.length && !n.leftOut?.length && !n.nextStep;
  if (empty) throw new InputError("The step note is empty: give at least a summary, sources, decisions, what was left out or notes for the next step.");
  const row = await ctx.repo.stepNotes.add({
    videoId,
    step: n.step,
    authorId: ctx.userId,
    actorKind: ctx.actor.kind,
    client: n.client ?? null,
    model: n.model ?? null,
    summary: n.summary ?? null,
    sources: n.sources ?? [],
    decisions: n.decisions ?? [],
    leftOut: n.leftOut ?? [],
    nextStep: n.nextStep ?? null,
  });
  await ctx.repo.events.add(ctx.actor, "step_note.saved", { step: n.step, noteId: row.id }, videoId);
  return row;
}

/** Save a step note on a video. A note never changes the video's step or status. */
export async function saveStepNote(ctx: Ctx, videoRef: string | number, input: StepNoteInput) {
  const video = await getVideoOrThrow(ctx, videoRef);
  return addNote(ctx, video.id, input);
}

export type StepNoteView = {
  id: string;
  step: Step;
  author: string | null;
  actorKind: string;
  viaClaude: boolean;
  client: string | null;
  model: string | null;
  summary: string | null;
  sources: { title?: string; url?: string; note?: string }[];
  decisions: string[];
  leftOut: string[];
  nextStep: string | null;
  createdAt: string;
};

function view(r: { note: StepNoteRow; authorName: string | null }): StepNoteView {
  const n = r.note;
  return {
    id: n.id,
    step: n.step as Step,
    author: r.authorName,
    actorKind: n.actorKind,
    viaClaude: n.actorKind === "claude",
    client: n.client,
    model: n.model,
    summary: n.summary,
    sources: (n.sources as StepNoteView["sources"] | null) ?? [],
    decisions: (n.decisions as string[] | null) ?? [],
    leftOut: (n.leftOut as string[] | null) ?? [],
    nextStep: n.nextStep,
    createdAt: n.createdAt.toISOString(),
  };
}

/** Every note of a video, oldest first (optionally of one step). */
export async function listStepNotes(ctx: Ctx, videoId: string, step?: Step): Promise<StepNoteView[]> {
  return (await ctx.repo.stepNotes.list(videoId, step)).map(view);
}

/** The latest note of each step that has one, in step order. */
export function latestPerStep(notes: StepNoteView[]): StepNoteView[] {
  const latest = new Map<Step, StepNoteView>();
  for (const n of notes) latest.set(n.step, n);
  return STEPS.flatMap((s) => (latest.has(s) ? [latest.get(s)!] : []));
}
