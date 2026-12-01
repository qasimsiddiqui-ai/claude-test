"use client";

// Small shared pieces of the video page.

import { useState } from "react";
import { AlertTriangleIcon, CheckIcon, CircleAlertIcon, CopyIcon, InfoIcon } from "lucide-react";
import { cn } from "cn";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DetailJob, Issue } from "./types";

export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card text-card-foreground", className)}>
      <header className="flex flex-col gap-x-4 gap-y-2 border-b px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 className="text-sm font-medium">{title}</h2>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function FreshBadge({ fresh, freshLabel = "Up to date", staleLabel = "Out of date" }: { fresh: boolean; freshLabel?: string; staleLabel?: string }) {
  return fresh ? (
    <Badge variant="outline" className="border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
      <CheckIcon data-icon="inline-start" />
      {freshLabel}
    </Badge>
  ) : (
    <Badge variant="outline" className="border-amber-500/30 text-amber-700 dark:text-amber-300">
      <AlertTriangleIcon data-icon="inline-start" />
      {staleLabel}
    </Badge>
  );
}

export function IssueIcon({ severity, className }: { severity: Issue["severity"]; className?: string }) {
  return severity === "error" ? (
    <CircleAlertIcon className={cn("size-3.5 shrink-0 text-destructive", className)} aria-label="Error" />
  ) : (
    <AlertTriangleIcon className={cn("size-3.5 shrink-0 text-amber-600 dark:text-amber-400", className)} aria-label="Warning" />
  );
}

/** Issues with their severity icon; `muted` lists them as plain notes (for stages the card has not reached). */
export function IssueList({ issues, className, muted }: { issues: Issue[]; className?: string; muted?: boolean }) {
  if (!issues.length) return null;
  return (
    <ul className={cn("space-y-1.5", muted && "text-muted-foreground", className)}>
      {issues.map((i, n) => (
        <li key={n} className="flex gap-2 text-sm">
          {muted ? <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden /> : <IssueIcon severity={i.severity} className="mt-0.5" />}
          <span className="min-w-0 break-words">{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function Hint({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-start gap-2 text-xs text-muted-foreground", className)}>
      <InfoIcon className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className={className}
            aria-label={`${label}: ${value}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                setDone(true);
                setTimeout(() => setDone(false), 1200);
              } catch {
                toast.error("Could not copy to the clipboard.");
              }
            }}
          />
        }
      >
        {done ? <CheckIcon /> : <CopyIcon />}
      </TooltipTrigger>
      <TooltipContent>{done ? "Copied" : label}</TooltipContent>
    </Tooltip>
  );
}

const JOB_LABEL: Record<string, string> = { tts: "Voice", stills: "Stills", render: "Render" };

export function jobLabel(j: Pick<DetailJob, "type">) {
  return JOB_LABEL[j.type] ?? j.type;
}

/** Inline progress for the newest active job of the given types. */
export function ActiveJob({ jobs, types, className }: { jobs: DetailJob[]; types: string[]; className?: string }) {
  const job = jobs.find((j) => types.includes(j.type) && (j.status === "queued" || j.status === "running"));
  if (!job) return null;
  const pct = Math.round(Math.min(1, Math.max(0, job.progress ?? 0)) * 100);
  return (
    <div className={cn("rounded-lg border bg-muted/40 px-3 py-2.5", className)} role="status" aria-live="polite">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs">
        <span className="font-medium">
          {jobLabel(job)} {job.status === "queued" ? "queued" : "running"}
          {job.message ? <span className="font-normal text-muted-foreground"> · {job.message}</span> : null}
        </span>
        <span className="tabular-nums text-muted-foreground">{job.status === "queued" ? "Waiting for the PC" : `${pct}%`}</span>
      </div>
      <Progress value={job.status === "queued" ? null : pct} aria-label={`${jobLabel(job)} progress`} />
    </div>
  );
}

export function formatMs(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return "–";
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

export function formatBytes(n: number | null | undefined) {
  if (!n) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const rtf = typeof Intl !== "undefined" ? new Intl.RelativeTimeFormat("en", { numeric: "auto" }) : null;

export function timeAgo(iso: string, now = Date.now()) {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (!rtf) return new Date(iso).toLocaleString();
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString()} className={cn("tabular-nums", className)} suppressHydrationWarning>
      {timeAgo(iso)}
    </time>
  );
}

export function initials(name: string | null | undefined) {
  return (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
