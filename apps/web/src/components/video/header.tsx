"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { STEP_LABELS } from "@studio/contracts";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CircleAlertIcon,
  HandIcon,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { stageStatusLabel, stageStatusStyle } from "@/lib/stage-style";
import { archiveVideoAction, updateIdeaAction } from "@/server/actions/video";
import { initials, IssueList, TimeAgo } from "./bits";
import { DiscussionToggle } from "./sidebar";
import { useVideo } from "./video-context";

export function VideoHeader() {
  const { data, videoId, run, archived, move, tab, setTab } = useVideo();
  const v = data.video;
  const current = data.steps.find((s) => s.current);
  // At a stop the way on is the stop panel in that step's tab (approve there, nowhere else).
  const atStop = Boolean(current?.stop && !current.approval?.valid);
  const router = useRouter();
  const { next, moving, blocked, moveNext, dismiss } = move;
  const approved = Boolean(v.finishedAt);
  const style = stageStatusStyle(approved ? "done" : v.stepStatus);
  const [archiveOpen, setArchiveOpen] = useState(false);

  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <Button variant="ghost" size="sm" className="-ml-2" nativeButton={false} render={<Link href="/board" />}>
          <ArrowLeftIcon data-icon="inline-start" />
          Board
        </Button>
        <span className="font-mono text-xs tabular-nums">#{v.number}</span>
        {data.style ? (
          <Badge variant="outline" render={<Link href={`/styles/${v.styleId}`} />} title="Style">
            {data.style.name} v{v.styleVersion}
          </Badge>
        ) : (
          <Badge variant="outline" className="border-amber-500/40 text-amber-800 dark:text-amber-300" title="This style was removed from the studio">
            {v.styleId} v{v.styleVersion} · no longer available
          </Badge>
        )}
        <Badge variant="outline" className="font-mono" title="Size">
          {v.size}
        </Badge>
        {v.pilot ? <Badge variant="outline">Pilot</Badge> : null}
        <Badge variant="outline" className={style.className}>
          {approved ? <CircleCheckBigIcon data-icon="inline-start" /> : <span className={cn("size-1.5 rounded-full", style.dotClassName)} aria-hidden />}
          {STEP_LABELS[v.step]} · {stageStatusLabel(v.stepStatus, approved)}
        </Badge>
        <span className="hidden text-xs sm:inline">
          In {STEP_LABELS[v.step]} since <TimeAgo iso={v.stepEnteredAt} />
        </span>
      </div>

      <div className="flex flex-col gap-3 @4xl/main:flex-row @4xl/main:items-start @4xl/main:justify-between">
        <TitleEditor />
        <div className="flex shrink-0 items-center gap-2">
          <AssigneePicker className="min-w-0 flex-1 sm:min-w-40 sm:flex-none" />
          <DiscussionToggle />
          {atStop && tab !== v.step ? (
            <Button variant="outline" onClick={() => setTab(v.step)}>
              <HandIcon data-icon="inline-start" />
              {STEP_LABELS[v.step]} stop
            </Button>
          ) : null}
          {next && !approved && !atStop ? (
            <Button onClick={() => void moveNext()} disabled={moving || archived || Boolean(data.styleGone)}>
              {moving ? <Spinner data-icon="inline-start" /> : null}
              <span className="hidden sm:inline">Move to</span>
              <span className="sm:hidden">Next:</span> {STEP_LABELS[next]}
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

      {blocked ? (
        <Alert variant="destructive" className="pr-10">
          <CircleAlertIcon />
          <AlertTitle>Cannot leave {STEP_LABELS[blocked.at]} yet</AlertTitle>
          <AlertDescription>
            <IssueList issues={blocked.issues} className="mt-1.5 text-foreground" />
          </AlertDescription>
          <Button variant="ghost" size="icon-xs" className="absolute top-2 right-2" aria-label="Dismiss" onClick={dismiss}>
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
