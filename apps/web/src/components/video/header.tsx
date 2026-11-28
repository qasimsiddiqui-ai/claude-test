"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { STAGES, STAGE_LABELS, type Stage } from "@studio/contracts";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CircleAlertIcon,
  CircleCheckBigIcon,
  MoreHorizontalIcon,
  PencilIcon,
  UserIcon,
  XIcon,
} from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { stageStatusStyle } from "@/lib/stage-style";
import { archiveVideoAction, moveVideoToAction, updateIdeaAction } from "@/server/actions/video";
import { initials, IssueList, TimeAgo } from "./bits";
import type { Issue } from "./types";
import { useVideo } from "./video-context";

export function VideoHeader() {
  const { data, videoId, run, format, archived } = useVideo();
  const v = data.video;
  const router = useRouter();
  const stageIdx = STAGES.indexOf(v.stage);
  const next = STAGES[stageIdx + 1] as Stage | undefined;
  const style = stageStatusStyle(v.stageStatus);
  const [moving, setMoving] = useState(false);
  const [blocked, setBlocked] = useState<{ at: Stage; issues: Issue[] } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);

  async function moveNext() {
    if (!next) return;
    setMoving(true);
    setBlocked(null);
    const r = await run(() => moveVideoToAction(videoId, next), {
      quiet: true,
      success: (res) => `Moved to ${STAGE_LABELS[next]}${res.queued ? `; ${res.queued} job${res.queued > 1 ? "s" : ""} queued for the PC` : ""}.`,
    });
    setMoving(false);
    if (!r.ok) {
      if (r.issues?.length) setBlocked({ at: (r.blockedAt as Stage) ?? v.stage, issues: r.issues });
      else setBlocked({ at: v.stage, issues: [{ severity: "error", code: "move", message: r.error }] });
    }
  }

  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <Button variant="ghost" size="sm" className="-ml-2" nativeButton={false} render={<Link href="/board" />}>
          <ArrowLeftIcon data-icon="inline-start" />
          Board
        </Button>
        <span className="font-mono text-xs tabular-nums">#{v.number}</span>
        <Badge variant="outline">{format ? format.name : `${v.formatId} v${v.formatVersion}`}</Badge>
        <Badge variant="outline" className={style.className}>
          <span className={cn("size-1.5 rounded-full", style.dotClassName)} aria-hidden />
          {STAGE_LABELS[v.stage]} · {style.label}
        </Badge>
        {v.approvedAt ? (
          <Badge className="bg-emerald-600 text-white dark:bg-emerald-500">
            <CircleCheckBigIcon data-icon="inline-start" />
            Approved
          </Badge>
        ) : null}
        <span className="hidden text-xs sm:inline">
          In {STAGE_LABELS[v.stage]} since <TimeAgo iso={v.stageEnteredAt} />
        </span>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <TitleEditor />
        <div className="flex items-center gap-2">
          <AssigneePicker className="min-w-0 flex-1 sm:min-w-40 sm:flex-none" />
          {next && !v.approvedAt ? (
            <Button onClick={moveNext} disabled={moving || archived}>
              {moving ? <Spinner data-icon="inline-start" /> : null}
              <span className="hidden sm:inline">Move to</span>
              <span className="sm:hidden">Next:</span> {STAGE_LABELS[next]}
              {moving ? null : <ArrowRightIcon data-icon="inline-end" />}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem variant="destructive" disabled={archived} onClick={() => setArchiveOpen(true)}>
                <ArchiveIcon />
                Archive video
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <StageStepper />

      {blocked ? (
        <Alert variant="destructive" className="pr-10">
          <CircleAlertIcon />
          <AlertTitle>Cannot leave {STAGE_LABELS[blocked.at]} yet</AlertTitle>
          <AlertDescription>
            <IssueList issues={blocked.issues} className="mt-1.5 text-foreground" />
          </AlertDescription>
          <Button variant="ghost" size="icon-xs" className="absolute top-2 right-2" aria-label="Dismiss" onClick={() => setBlocked(null)}>
            <XIcon />
          </Button>
        </Alert>
      ) : null}

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive #{v.number}?</AlertDialogTitle>
            <AlertDialogDescription>
              The video leaves the board. Its script, files and history are kept, and you can still open it from its link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                const r = await run(() => archiveVideoAction(videoId), { success: `#${v.number} archived.` });
                setArchiveOpen(false);
                if (r.ok) router.push("/board");
              }}
            >
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </header>
  );
}

function TitleEditor() {
  const { data, videoId, run } = useVideo();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(data.video.title);
  const [saving, setSaving] = useState(false);

  async function save() {
    const title = value.trim();
    if (!title) return;
    if (title === data.video.title) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const r = await run(() => updateIdeaAction(videoId, { title }));
    setSaving(false);
    if (r.ok) setEditing(false);
  }

  if (editing) {
    return (
      <form
        className="flex min-w-0 flex-1 items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Input
          autoFocus
          value={value}
          maxLength={200}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setValue(data.video.title);
              setEditing(false);
            }
          }}
          aria-label="Video title"
          className="h-10 text-lg font-semibold md:text-xl"
        />
        <Button type="submit" size="icon" disabled={saving || !value.trim()} aria-label="Save title">
          {saving ? <Spinner /> : <CheckIcon />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cancel"
          onClick={() => {
            setValue(data.video.title);
            setEditing(false);
          }}
        >
          <XIcon />
        </Button>
      </form>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setValue(data.video.title);
        setEditing(true);
      }}
      className="group/title -mx-1.5 flex min-w-0 items-start gap-2 rounded-md px-1.5 py-0.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      aria-label={`Title: ${data.video.title}. Click to edit.`}
    >
      <h1 className="text-xl font-semibold tracking-tight text-balance md:text-2xl">{data.video.title}</h1>
      <PencilIcon className="mt-2 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/title:opacity-100 group-focus-visible/title:opacity-100" />
    </button>
  );
}

const UNASSIGNED = "__none__";

export function AssigneePicker({ className }: { className?: string }) {
  const { data, videoId, run } = useVideo();
  const members = data.members;
  const current = data.video.assigneeId ?? UNASSIGNED;
  const items = [{ value: UNASSIGNED, label: "Unassigned" }, ...members.map((m) => ({ value: m.userId, label: m.name }))];
  const member = members.find((m) => m.userId === data.video.assigneeId);
  return (
    <Select
      items={items}
      value={current}
      onValueChange={(val) => {
        const assigneeId = val === UNASSIGNED || val === null ? null : String(val);
        if (assigneeId === data.video.assigneeId) return;
        void run(() => updateIdeaAction(videoId, { assigneeId }), { success: assigneeId ? `Assigned to ${members.find((m) => m.userId === assigneeId)?.name}.` : "Unassigned." });
      }}
    >
      <SelectTrigger className={cn("min-w-40", className)} aria-label="Assignee">
        {member ? (
          <Avatar className="size-5">
            {member.image ? <AvatarImage src={member.image} alt="" /> : null}
            <AvatarFallback className="text-[10px]">{initials(member.name)}</AvatarFallback>
          </Avatar>
        ) : (
          <UserIcon className="text-muted-foreground" />
        )}
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function StageStepper() {
  const { data, setTab } = useVideo();
  const current = STAGES.indexOf(data.video.stage);
  const nav = useRef<HTMLElement>(null);
  // On narrow screens the stepper scrolls: keep the current stage in view.
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>("[aria-current=step]");
    if (el && nav.current && nav.current.scrollWidth > nav.current.clientWidth) {
      nav.current.scrollLeft = el.offsetLeft - nav.current.clientWidth / 2 + el.clientWidth / 2;
    }
  }, [current]);
  return (
    <nav ref={nav} aria-label="Pipeline" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ol className="flex min-w-max items-center gap-1 md:min-w-0">
        {STAGES.map((s, i) => {
          const check = data.checks[i];
          const isCurrent = i === current;
          const isPast = i < current || (isCurrent && Boolean(data.video.approvedAt));
          const openIssues = check?.issues.length ?? 0;
          const statusStyle = stageStatusStyle(data.video.stageStatus);
          return (
            <li key={s} className="flex shrink-0 items-center gap-1 md:min-w-0 md:flex-1 md:shrink">
              <div
                className={cn(
                  "flex w-full min-w-0 items-center gap-1 rounded-lg border py-1 pr-1 pl-1 transition-colors",
                  isCurrent ? "border-primary/40 bg-primary/5 shadow-xs" : "border-transparent",
                )}
              >
                <button
                  type="button"
                  onClick={() => setTab(s)}
                  aria-current={isCurrent ? "step" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-medium tabular-nums",
                      isPast && "border-transparent bg-primary text-primary-foreground",
                      isCurrent && !isPast && "border-primary text-primary",
                      !isPast && !isCurrent && "text-muted-foreground",
                    )}
                  >
                    {isPast ? <CheckIcon className="size-3" /> : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block truncate font-medium", !isCurrent && !isPast && "text-muted-foreground")}>{STAGE_LABELS[s]}</span>
                    {isCurrent ? (
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <span className={cn("size-1.5 rounded-full", statusStyle.dotClassName)} aria-hidden />
                        {data.video.approvedAt ? "Approved" : statusStyle.label}
                      </span>
                    ) : null}
                  </span>
                </button>
                {check ? <CheckIndicator stage={s} ok={check.ok} issues={check.issues} count={openIssues} future={i > current} /> : null}
              </div>
              {i < STAGES.length - 1 ? <span className="hidden h-px w-2 shrink-0 bg-border lg:block" aria-hidden /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function CheckIndicator({ stage, ok, issues, count, future }: { stage: Stage; ok: boolean; issues: Issue[]; count: number; future: boolean }) {
  const { setTab } = useVideo();
  if (ok) {
    return (
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center",
          future ? "text-muted-foreground/60" : "text-emerald-600 dark:text-emerald-400",
        )} title={`${STAGE_LABELS[stage]} check passes`}>
        <CheckIcon className="size-3.5" aria-label={`${STAGE_LABELS[stage]} check passes`} />
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground outline-none hover:bg-muted-foreground/15 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={`${count} open issue${count === 1 ? "" : "s"} in ${STAGE_LABELS[stage]}`}
          />
        }
      >
        {count}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <div className="text-sm font-medium">To leave {STAGE_LABELS[stage]}</div>
        <IssueList issues={issues.slice(0, 8)} />
        {issues.length > 8 ? <p className="text-xs text-muted-foreground">and {issues.length - 8} more.</p> : null}
        <Button size="sm" variant="outline" className="self-start" onClick={() => setTab(stage)}>
          Open {STAGE_LABELS[stage]}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
