"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {


  CheckCircle2Icon,

  CpuIcon,
  EyeIcon,
  HourglassIcon,
  LayersIcon,
  MonitorIcon,
  PlusIcon,
  SparklesIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StageStatusBadge } from "@/components/stage-status-badge";
import { NewVideoDialog } from "@/components/shell/new-video-dialog";
import { describeEvent, eventActor, jobLabel } from "@/lib/format";
import { TimeAgo } from "@/components/time-ago";
import { cn } from "@/lib/utils";
import type { OverviewView } from "@/server/core/views";
import { FinishedChart } from "./finished-chart";

async function fetchOverview(): Promise<OverviewView> {
  const res = await fetch("/api/overview", { cache: "no-store" });
  if (!res.ok) throw new Error(`Overview request failed (${res.status})`);
  return res.json();
}

export function Overview({ initial }: { initial: OverviewView }) {
  const { data } = useQuery({
    queryKey: ["overview"],
    queryFn: fetchOverview,
    initialData: initial,
    refetchInterval: 8_000,
  });
  const v = data ?? initial;
  const totalFinished = v.perWeek.reduce((n, w) => n + w.finished, 0);
  const isEmpty = v.stats.inPipeline === 0 && totalFinished === 0 && v.events.length === 0;
  const online = v.workers.some((w) => w.online);

  return (
    <div className="@container/main flex flex-1 flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-wrap items-end justify-between gap-2 px-4 lg:px-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
          <p className="text-sm text-muted-foreground">What is moving, what is waiting, and what needs you.</p>
        </div>
      </div>

      {isEmpty ? <WelcomeCard hasWorker={v.workers.length > 0} /> : null}

      <StatCards stats={v.stats} online={online} hasWorker={v.workers.length > 0} />

      <div className="grid grid-cols-1 gap-4 px-4 lg:px-6 @5xl/main:grid-cols-3">
        <Card className="@5xl/main:col-span-2">
          <CardHeader>
            <CardTitle>Finished per week</CardTitle>
            <CardDescription>Videos that reached Final in the last 12 weeks · {totalFinished} total</CardDescription>
          </CardHeader>
          <CardContent className="relative px-2 sm:px-4">
            <FinishedChart data={v.perWeek} />
            {totalFinished === 0 ? (
              <p className="pointer-events-none absolute inset-0 flex items-center justify-center pb-6 text-sm text-muted-foreground">
                Finished videos will show up here.
              </p>
            ) : null}
          </CardContent>
        </Card>
        <WorkerStatus workers={v.workers} running={v.running} />
      </div>

      <StepStrip counts={v.stepCounts} />

      <div className="grid grid-cols-1 gap-4 px-4 lg:px-6 @5xl/main:grid-cols-3">
        <AttentionCard items={v.attention} />
        <ActivityCard events={v.events} />
      </div>
    </div>
  );
}

function WelcomeCard({ hasWorker }: { hasWorker: boolean }) {
  return (
    <div className="px-4 lg:px-6">
      <Card className="bg-linear-to-br from-primary/[0.04] to-card">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border bg-background">
            <SparklesIcon className="size-5" />
          </div>
          <div className="flex-1">
            <p className="font-medium">Start your first video</p>
            <p className="text-sm text-muted-foreground">
              Create a video with a title, a style and a size, or start from a style on the{" "}
              <Link href="/styles" className="underline underline-offset-2">
                Styles
              </Link>{" "}
              page. Then connect Claude to research and script it
              {hasWorker ? "." : ", and add a worker for voice and rendering."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!hasWorker ? (
              <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/settings#workers" />}>
                Add a worker
              </Button>
            ) : null}
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/settings#claude" />}>
              Connect Claude
            </Button>
            <NewVideoDialog
              trigger={
                <Button size="sm">
                  <PlusIcon data-icon="inline-start" />
                  New video
                </Button>
              }
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCards({ stats, online, hasWorker }: { stats: OverviewView["stats"]; online: boolean; hasWorker: boolean }) {
  const items = [
    { label: "In pipeline", value: stats.inPipeline, icon: LayersIcon, hint: "Videos not yet in Final", href: "/board" },
    {
      label: "Waiting for a worker",
      value: stats.waitingForWorker,
      icon: HourglassIcon,
      hint: !hasWorker ? "No worker added yet" : online ? "Worker online" : "Worker offline: jobs wait",
      href: hasWorker ? "/board" : "/settings#workers",
      warn: stats.waitingForWorker > 0 && !online,
    },
    { label: "Waiting at a stop", value: stats.waitingAtStop, icon: EyeIcon, hint: "Script and Preview, for an owner or admin", href: "/board" },
    { label: "Finished this week", value: stats.finishedThisWeek, icon: CheckCircle2Icon, hint: "Reached Final in the last 7 days", href: "/board" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 px-4 md:gap-4 lg:px-6 @5xl/main:grid-cols-4">
      {items.map((s) => (
        <Link
          key={s.label}
          href={s.href}
          className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card className="h-full gap-3 transition-colors group-hover:bg-muted/40">
            <CardHeader>
              <CardDescription className="flex items-center gap-2 text-xs sm:text-sm">
                <s.icon className="size-4 shrink-0" />
                {s.label}
              </CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums sm:text-3xl">{s.value}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className={cn("text-xs text-muted-foreground", s.warn && "text-amber-700 dark:text-amber-300")}>{s.hint}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}

function WorkerStatus({ workers, running }: { workers: OverviewView["workers"]; running: OverviewView["running"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Workers</CardTitle>
        <CardDescription>Voice and rendering run on a worker, on any machine.</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/settings#workers" />}>
            Manage
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {workers.length === 0 ? (
          <Empty className="border border-dashed p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MonitorIcon />
              </EmptyMedia>
              <EmptyTitle>No worker yet</EmptyTitle>
              <EmptyDescription>Add a worker in Settings to make voice clips and renders.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" nativeButton={false} render={<Link href="/settings#workers" />}>
                Add worker
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {workers.map((w) => (
              <li key={w.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                <CpuIcon className="size-4 text-muted-foreground" />
                <span className="flex-1 truncate text-sm font-medium">{w.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    aria-hidden
                    className={cn("size-2 rounded-full", w.online ? "bg-emerald-500" : "bg-muted-foreground/40")}
                  />
                  {w.online ? "Online" : <TimeAgo iso={w.lastSeenAt} prefix="Offline · seen " />}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">Running now</p>
          {running.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing running.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {running.map((j) => (
                <li key={j.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 text-sm">
                    <Badge variant="outline" className="font-normal">
                      {jobLabel(j.type)}
                    </Badge>
                    <Link href={`/videos/${j.videoNumber ?? ""}`} className="min-w-0 flex-1 truncate hover:underline">
                      {j.videoNumber != null ? <span className="text-muted-foreground">#{j.videoNumber} </span> : null}
                      {j.videoTitle ?? "Video"}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">{Math.round(j.progress * 100)}%</span>
                  </div>
                  <Progress value={Math.round(j.progress * 100)} aria-label={`${jobLabel(j.type)} progress`} />
                  {j.message ? <p className="truncate text-xs text-muted-foreground">{j.message}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function StepStrip({ counts }: { counts: OverviewView["stepCounts"] }) {
  const max = Math.max(1, ...counts.map((c) => c.count));
  return (
    <div className="px-4 lg:px-6">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-sm">By step</CardTitle>
        </CardHeader>
        <CardContent className="px-4">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {counts.map((c) => (
              <li key={c.step}>
                <Link
                  href="/board"
                  className="flex flex-col gap-2 rounded-lg border px-3 py-2.5 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-muted-foreground">{c.label}</span>
                    <span className="text-lg font-semibold tabular-nums">{c.count}</span>
                  </span>
                  <span className="h-1 w-full overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-foreground/70"
                      style={{ width: `${(c.count / max) * 100}%` }}
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

function AttentionCard({ items }: { items: OverviewView["attention"] }) {
  return (
    <Card className="@5xl/main:col-span-2">
      <CardHeader>
        <CardTitle>Needs attention</CardTitle>
        <CardDescription>Failed jobs and videos waiting at a stop for an owner or admin.</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {items.length === 0 ? (
          <div className="mx-4 flex items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            <CheckCircle2Icon className="size-4 text-emerald-600 dark:text-emerald-400" />
            All clear. Nothing failed and nothing is waiting on you.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28 pl-4">Status</TableHead>
                <TableHead>Video</TableHead>
                <TableHead className="hidden md:table-cell">Detail</TableHead>
                <TableHead className="w-24 pr-4 text-right">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((a, i) => (
                <TableRow key={`${a.kind}-${a.videoId}-${i}`} className="group relative">
                  <TableCell className="pl-4">
                    <StageStatusBadge status={a.kind === "failed" ? "failed" : "needs_review"} />
                  </TableCell>
                  <TableCell className="max-w-56">
                    <Link
                      href={`/videos/${a.videoId}`}
                      className="flex min-w-0 items-center gap-1.5 font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                    >
                      <span className="text-muted-foreground tabular-nums">#{a.number}</span>
                      <span className="truncate">{a.title}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden max-w-80 md:table-cell">
                    <Tooltip>
                      <TooltipTrigger render={<span className="block truncate text-muted-foreground" />}>{a.detail}</TooltipTrigger>
                      <TooltipContent className="max-w-sm">{a.detail}</TooltipContent>
                    </Tooltip>
                  </TableCell>
                  <TableCell className="pr-4 text-right text-xs text-muted-foreground">
                    <TimeAgo iso={a.at} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function ActivityCard({ events }: { events: OverviewView["events"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
        <CardDescription>Across the workspace.</CardDescription>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet. Create a video to get started.</p>
        ) : (
          <ol className="relative flex flex-col gap-3 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-border">
            {events.slice(0, 14).map((e) => {
              const actor = eventActor(e);
              const sentence = describeEvent(e);
              const body = (
                <>
                  <span className="font-medium">{actor.name}</span> {sentence}
                  {actor.viaClaude ? (
                    <span className="ml-1 inline-flex items-center gap-1 rounded-full border px-1.5 text-[10px] text-muted-foreground">
                      via Claude
                    </span>
                  ) : null}
                </>
              );
              return (
                <li key={e.id} className="relative flex gap-3 pl-5 text-sm">
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-1.5 left-0 size-[11px] rounded-full border-2 border-card",
                      e.type.includes("failed") || e.type.includes("blocked")
                        ? "bg-red-500"
                        : e.type === "approval.given"
                          ? "bg-emerald-500"
                          : actor.viaClaude
                            ? "bg-violet-500"
                            : "bg-muted-foreground/50",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    {e.videoId ? (
                      <Link href={`/videos/${e.videoId}`} className="leading-snug hover:underline">
                        {body}
                      </Link>
                    ) : (
                      <p className="leading-snug">{body}</p>
                    )}
                    <TimeAgo iso={e.createdAt} className="block text-xs text-muted-foreground" />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

