"use client";

// A step's notes (docs/GLOSSARY.md "Step note"): who did the step with which
// model, the sources, decisions, what was left out and notes for the next step.
// Newest first; older notes fold away.

import { useState } from "react";
import { STEP_LABELS, type Step } from "@studio/contracts";
import { ChevronDownIcon, NotebookTextIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Section, TimeAgo } from "./bits";
import type { Detail } from "./types";
import { useVideo } from "./video-context";

type Note = Detail["stepNotes"][number];

export function StepNotes({ step }: { step: Step }) {
  const { data } = useVideo();
  const notes = data.stepNotes.filter((n) => n.step === step).reverse();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? notes : notes.slice(0, 1);
  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <NotebookTextIcon className="size-4 text-muted-foreground" />
          {STEP_LABELS[step]} step notes
        </span>
      }
      description="What this step saved with its output, so whoever does the next step has the history."
    >
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No step note yet. Claude saves one with each step&apos;s output.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {shown.map((n, i) => (
            <NoteView key={n.id} note={n} latest={i === 0} />
          ))}
          {notes.length > 1 ? (
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              <ChevronDownIcon data-icon="inline-start" className={cn("transition-transform", showAll && "rotate-180")} />
              {showAll ? "Show the latest only" : `Show ${notes.length - 1} earlier note${notes.length > 2 ? "s" : ""}`}
            </Button>
          ) : null}
        </div>
      )}
    </Section>
  );
}

function NoteView({ note: n, latest }: { note: Note; latest: boolean }) {
  return (
    <article className={cn("flex flex-col gap-3 text-sm", !latest && "border-t pt-4")}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{n.author ?? "Someone"}</span>
        {n.viaClaude ? <span className="text-violet-600 dark:text-violet-400">via Claude</span> : null}
        {n.client ? <span>in {n.client}</span> : null}
        {n.model ? <span className="rounded-sm bg-muted px-1.5 py-px font-mono text-[11px]">{n.model}</span> : null}
        <span aria-hidden>·</span>
        <TimeAgo iso={n.createdAt} />
        {latest ? null : <span className="ml-auto">earlier</span>}
      </header>
      {n.summary ? <p className="whitespace-pre-wrap">{n.summary}</p> : null}
      <div className="grid gap-3 @3xl/main:grid-cols-2">
        {n.sources.length ? (
          <Part title="Sources">
            <ul className="flex flex-col gap-1">
              {n.sources.map((s, i) => (
                <li key={i} className="min-w-0 break-words">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-foreground">
                      {s.title || s.url}
                    </a>
                  ) : (
                    (s.title ?? "Untitled")
                  )}
                  {s.note ? <span className="text-muted-foreground"> · {s.note}</span> : null}
                </li>
              ))}
            </ul>
          </Part>
        ) : null}
        {n.decisions.length ? <ListPart title="Decisions" items={n.decisions} /> : null}
        {n.leftOut.length ? <ListPart title="Left out" items={n.leftOut} /> : null}
        {n.nextStep ? (
          <Part title="For the next step">
            <p className="whitespace-pre-wrap">{n.nextStep}</p>
          </Part>
        ) : null}
      </div>
    </article>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-muted/20 px-3 py-2.5">
      <h4 className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</h4>
      <div className="text-sm">{children}</div>
    </div>
  );
}

function ListPart({ title, items }: { title: string; items: string[] }) {
  return (
    <Part title={title}>
      <ul className="flex list-disc flex-col gap-1 pl-4">
        {items.map((d, i) => (
          <li key={i} className="break-words">
            {d}
          </li>
        ))}
      </ul>
    </Part>
  );
}
