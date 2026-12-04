"use client";

import Link from "next/link";
import { ClockIcon, HandIcon, TriangleAlertIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StageStatusBadge } from "@/components/stage-status-badge";
import { daysSince, initials, jobLabel } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { stageStatusLabel, stageStatusStyle } from "@/lib/stage-style";
import { cn } from "@/lib/utils";
import type { BoardCard as Card } from "@/server/core/views";

export type CardMember = { userId: string; name: string; image: string | null };

export function BoardCardBody({
  card,
  styleName,
  assignee,
  canApprove,
  overlay = false,
}: {
  card: Card;
  styleName: string;
  assignee: CardMember | null;
  /** The person looking may approve stops (owner or admin). */
  canApprove: boolean;
  overlay?: boolean;
}) {
  const now = useNow();
  const days = now === null ? null : daysSince(card.stepEnteredAt, now);
  const status = card.finished ? "done" : card.stepStatus;
  const running = card.job?.status === "running";
  const pct = Math.round((card.job?.progress ?? 0) * 100);
  return (
    <div
      className={cn(
        "group/card relative flex gap-3 rounded-lg border bg-card p-3 text-card-foreground shadow-xs transition-[border-color,box-shadow]",
        "hover:border-foreground/20 hover:shadow-sm",
        card.waitingAtStop && "border-violet-500/40 ring-1 ring-violet-500/20 hover:border-violet-500/60 dark:border-violet-400/40",
        overlay && "rotate-[1.5deg] border-foreground/20 shadow-lg",
      )}
    >
      {card.thumbnailUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed R2 URL, not optimisable
        <img
          src={card.thumbnailUrl}
          alt=""
          className={cn(
            "w-11 shrink-0 self-start rounded-md border bg-muted object-cover",
            card.size === "16:9" ? "aspect-video w-16" : card.size === "1:1" ? "aspect-square" : "aspect-[9/16]",
          )}
          draggable={false}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono tabular-nums">#{card.number}</span>
          <span className="truncate rounded-sm bg-muted px-1.5 py-px text-[11px]" title={`Style: ${styleName}`}>
            {styleName}
          </span>
          <span className="shrink-0 rounded-sm border px-1 py-px font-mono text-[10px] tabular-nums" title={`Size: ${card.size}`}>
            {card.size}
          </span>
          <span className="ml-auto">
            {assignee ? (
              <Tooltip>
                <TooltipTrigger render={<span className="relative z-10 inline-flex" />}>
                  <Avatar className="size-5">
                    {assignee.image ? <AvatarImage src={assignee.image} alt="" /> : null}
                    <AvatarFallback className="text-[9px]">{initials(assignee.name)}</AvatarFallback>
                  </Avatar>
                </TooltipTrigger>
                <TooltipContent>Assigned to {assignee.name}</TooltipContent>
              </Tooltip>
            ) : null}
          </span>
        </div>
        {overlay ? (
          <p className="line-clamp-2 text-sm leading-snug font-medium">{card.title}</p>
        ) : (
          <Link
            href={`/videos/${card.id}`}
            draggable={false}
            // Enter on the link opens the video instead of picking the card up.
            onKeyDown={(e) => e.stopPropagation()}
            className="line-clamp-2 text-sm leading-snug font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {card.title}
          </Link>
        )}
        <div className="flex items-center gap-2">
          <StageStatusBadge status={status} label={stageStatusLabel(card.stepStatus, card.finished)} />
          {card.job && card.job.status === "queued" && status !== "queued" ? (
            <span className="text-[11px] text-muted-foreground">{jobLabel(card.job.type)} queued</span>
          ) : null}
          <span
            className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums"
            title={days === null ? undefined : `${days} day${days === 1 ? "" : "s"} in this step`}
          >
            <ClockIcon className="size-3" />
            {days === null ? "" : days === 0 ? "today" : `${days}d`}
          </span>
        </div>
        {card.styleGone ? (
          <p className="flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-1 text-[11px] text-amber-800 dark:text-amber-300">
            <TriangleAlertIcon className="size-3 shrink-0" />
            Style no longer available: read or archive it
          </p>
        ) : null}
        {card.waitingAtStop ? (
          <p className="flex items-center gap-1.5 rounded-md bg-violet-500/10 px-2 py-1 text-[11px] text-violet-700 dark:text-violet-300">
            <HandIcon className="size-3 shrink-0" />
            {canApprove ? "Stop: open it to approve or send back" : "Stop: waits for an owner or admin"}
          </p>
        ) : null}
        {running ? (
          <div className="flex flex-col gap-1">
            <div className="h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${jobLabel(card.job!.type)} progress`}>
              <div className={cn("h-full rounded-full transition-[width] duration-500", stageStatusStyle("running").dotClassName)} style={{ width: `${pct}%` }} />
            </div>
            <p className="truncate text-[11px] text-muted-foreground">
              {jobLabel(card.job!.type)} · {pct}%{card.job!.message ? ` · ${card.job!.message}` : ""}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
