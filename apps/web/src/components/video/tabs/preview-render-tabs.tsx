"use client";

import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, ClapperboardIcon, FilmIcon, ImagesIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { stageStatusStyle } from "@/lib/stage-style";
import { cancelJobAction, queueJobAction } from "@/server/actions/video";
import { ActiveJob, formatBytes, formatMs, FreshBadge, jobLabel, Section, TimeAgo } from "../bits";
import { StageCheck } from "../stage-check";
import type { Detail, DetailJob } from "../types";
import { stableUrl, useVideo } from "../video-context";

type Render = NonNullable<Detail["draft"]>;

/** The frame shape of a video of this size, for stills and players. */
export function aspectClass(size: string) {
  return size === "16:9" ? "aspect-video" : size === "1:1" ? "aspect-square" : "aspect-[9/16]";
}

function useQueue() {
  const { data, videoId, run } = useVideo();
  const [busy, setBusy] = useState<string | null>(null);
  const active = (type: string) => data.jobs.some((j) => j.type === type && (j.status === "queued" || j.status === "running"));
  const queue = async (key: string, input: Parameters<typeof queueJobAction>[1]) => {
    setBusy(key);
    await run(() => queueJobAction(videoId, input), { success: (r) => r.message });
    setBusy(null);
  };
  return { busy, active, queue };
}

/** Preview: key stills and the low-resolution draft, then the stop. */
export function PreviewTab() {
  const { data } = useVideo();
  const { busy, active, queue } = useQueue();
  const [still, setStill] = useState<number | null>(null);
  const fps = data.timeline?.fps ?? 30;
  const poster = data.stills[0] ? stableUrl(data.stills[0].id, data.stills[0].url) : undefined;
  const aspect = aspectClass(data.video.size);
  const wide = data.video.size === "16:9";

  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="preview" />
      <ActiveJob jobs={data.jobs} types={["render", "stills"]} />

      <Section
        title="Stills"
        description={data.stills.length ? "One frame per scene. Check for clipped text, empty areas or a wrong image before approving." : "Key frames rendered on a worker, quicker than a full render."}
        actions={
          <>
            {data.stills.length ? <FreshBadge fresh={data.stillsFresh} /> : null}
            <Button size="sm" variant="outline" onClick={() => queue("stills", { type: "stills" })} disabled={busy !== null || active("stills") || !data.video.spec}>
              {busy === "stills" ? <Spinner data-icon="inline-start" /> : <ImagesIcon data-icon="inline-start" />}
              {data.stills.length ? "Remake stills" : "Make stills"}
            </Button>
          </>
        }
      >
        {data.stills.length === 0 ? (
          <Empty className="border border-dashed py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImagesIcon />
              </EmptyMedia>
              <EmptyTitle>No stills yet</EmptyTitle>
              <EmptyDescription>
                {data.video.spec ? "Entering Preview queues them; a worker renders them in a few seconds." : "Save a valid script first."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className={wide ? "grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4" : "grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"}>
            {data.stills.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setStill(i)}
                  className="group/still block w-full overflow-hidden rounded-lg border bg-muted text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  aria-label={`Open still at frame ${s.frame ?? "?"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links */}
                  <img src={stableUrl(s.id, s.url)} alt="" loading="lazy" className={`${aspect} w-full object-cover transition-transform group-hover/still:scale-[1.02]`} />
                  <span className="flex justify-between px-1.5 py-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                    <span>f{s.frame ?? "?"}</span>
                    <span>{s.frame !== null ? `${(s.frame / fps).toFixed(1)}s` : ""}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <RenderCard
        title="Draft"
        description="Low resolution, for checking timing and layout before the final render."
        render={data.draft}
        poster={poster}
        aspect={aspect}
        action={
          <Button size="sm" variant="outline" onClick={() => queue("draft", { type: "render", quality: "draft" })} disabled={busy !== null || active("render") || !data.video.spec}>
            {busy === "draft" ? <Spinner data-icon="inline-start" /> : <FilmIcon data-icon="inline-start" />}
            {data.draft ? "Render the draft again" : "Render draft"}
          </Button>
        }
      />

      <StillViewer stills={data.stills} fps={fps} index={still} onIndex={setStill} />
    </div>
  );
}

/** Render: the final render, its file checks and the log of every job. */
export function RenderTab() {
  const { data } = useVideo();
  const { busy, active, queue } = useQueue();
  const poster = data.stills[0] ? stableUrl(data.stills[0].id, data.stills[0].url) : undefined;
  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="render" />
      <ActiveJob jobs={data.jobs} types={["render"]} />
      <RenderCard
        title="Final render"
        description="Full quality, with music and effects mixed in. When it passes its file checks the video reaches Final by itself."
        render={data.final}
        poster={poster}
        aspect={aspectClass(data.video.size)}
        action={
          <>
            <Button size="sm" onClick={() => queue("final", { type: "render", quality: "final" })} disabled={busy !== null || active("render") || !data.video.spec}>
              {busy === "final" ? <Spinner data-icon="inline-start" /> : <ClapperboardIcon data-icon="inline-start" />}
              {data.final ? "Render again" : "Render final"}
            </Button>
            {data.final?.fresh ? (
              <Badge variant="outline" className="h-7 border-emerald-500/30 px-2.5 text-emerald-700 dark:text-emerald-300">
                <CircleCheckIcon data-icon="inline-start" />
                Up to date
              </Badge>
            ) : null}
          </>
        }
      />
      <RenderLog jobs={data.jobs} />
    </div>
  );
}

function RenderCard({
  title,
  description,
  render,
  poster,
  aspect,
  action,
}: {
  title: string;
  description: string;
  render: Render | null;
  poster?: string;
  aspect: string;
  action: React.ReactNode;
}) {
  return (
    <Section title={title} description={description} actions={render ? <FreshBadge fresh={render.fresh} /> : null} className="flex flex-col">
      <div className="flex flex-col gap-3">
        {render ? (
          <>
            <video
              key={render.id}
              controls
              playsInline
              preload="metadata"
              poster={poster}
              src={stableUrl(render.id, render.url)}
              className={`mx-auto max-h-[520px] w-full rounded-lg bg-black object-contain ${aspect} ${aspect === "aspect-video" ? "max-w-3xl" : "max-w-sm"}`}
              aria-label={`${title} render`}
            />
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>{formatMs(render.durationMs)}</span>
              {render.width && render.height ? (
                <span>
                  {render.width}×{render.height}
                </span>
              ) : null}
              <span>{formatBytes(render.sizeBytes)}</span>
              <span>
                <TimeAgo iso={String(render.createdAt)} />
              </span>
            </div>
            {render.sounds ? <SoundsLine sounds={render.sounds} /> : null}
            {!render.fresh ? <p className="text-xs text-amber-700 dark:text-amber-300">The script, voice or sound changed after this render. Render again to see the changes.</p> : null}
          </>
        ) : (
          <div className="flex h-48 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground">
            <FilmIcon className="size-5" />
            No {title.toLowerCase()} render yet
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">{action}</div>
      </div>
    </Section>
  );
}

/** What the render mixed in: the music's source and the effects (recorded by the worker). */
function SoundsLine({ sounds }: { sounds: NonNullable<Render["sounds"]> }) {
  const music =
    sounds.music.source === "file"
      ? `${sounds.music.name ?? "a sound file"}${sounds.music.library ? " (Library)" : ""}`
      : sounds.music.source === "recipe"
        ? `generated from ${sounds.music.name ?? "the video's recipe"}`
        : sounds.music.source === "style"
          ? "generated from the style's recipe"
          : "none";
  const files = sounds.effects.filter((e) => e.source === "file");
  const generated = sounds.effects.filter((e) => e.source === "generated").reduce((n, e) => n + e.count, 0);
  return (
    <p className="text-xs text-muted-foreground">
      Music: {music}. Effects: {files.length ? `${files.map((e) => `${e.name ?? e.assetId} at ${e.cue} (${e.count}×)`).join(", ")}; ` : ""}
      {generated} generated. {sounds.loudnessLufs} LUFS{sounds.ducked ? ", ducked under the voice" : ""}.
    </p>
  );
}

function RenderLog({ jobs }: { jobs: DetailJob[] }) {
  const { run } = useVideo();
  const [cancelling, setCancelling] = useState<string | null>(null);
  return (
    <Section title="Render log" description="Every job for this video: voice clips, stills and renders, with their errors.">
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs yet. Jobs appear here when the video enters Voice, Preview or Render, or when you start one.</p>
      ) : (
        <div className="-mx-4 overflow-x-auto">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Job</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-40">Progress</TableHead>
                <TableHead>Tries</TableHead>
                <TableHead>Started</TableHead>
                <TableHead>Finished</TableHead>
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((j) => {
                const style = stageStatusStyle(j.status === "cancelled" ? "todo" : j.status);
                const live = j.status === "queued" || j.status === "running";
                return (
                  <TableRow key={j.id}>
                    <TableCell className="pl-4 align-top">
                      <div className="font-medium">{jobLabel(j)}</div>
                      {j.error ? <div className="max-w-xs text-xs whitespace-normal text-destructive">{j.error}</div> : j.message ? <div className="max-w-xs text-xs whitespace-normal text-muted-foreground">{j.message}</div> : null}
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge variant="outline" className={style.className}>
                        {j.status === "cancelled" ? "Cancelled" : j.status === "done" ? "Finished" : style.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex items-center gap-2">
                        <div className="h-1 w-24 overflow-hidden rounded-full bg-muted">
                          <div className={`h-full ${style.dotClassName}`} style={{ width: `${Math.round(Math.min(1, Math.max(0, j.progress)) * 100)}%` }} />
                        </div>
                        <span className="text-xs text-muted-foreground tabular-nums">{Math.round(Math.min(1, Math.max(0, j.progress)) * 100)}%</span>
                      </div>
                    </TableCell>
                    <TableCell className="align-top tabular-nums">{j.attempts}</TableCell>
                    <TableCell className="align-top text-xs text-muted-foreground">
                      <TimeAgo iso={j.createdAt} />
                    </TableCell>
                    <TableCell className="align-top text-xs text-muted-foreground">{j.finishedAt ? <TimeAgo iso={j.finishedAt} /> : "–"}</TableCell>
                    <TableCell className="pr-4 text-right align-top">
                      {live ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          disabled={cancelling === j.id}
                          onClick={async () => {
                            setCancelling(j.id);
                            await run(() => cancelJobAction(j.id), { success: "Job cancelled." });
                            setCancelling(null);
                          }}
                        >
                          {cancelling === j.id ? <Spinner data-icon="inline-start" /> : <XIcon data-icon="inline-start" />}
                          Cancel
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </Section>
  );
}

function StillViewer({ stills, fps, index, onIndex }: { stills: Detail["stills"]; fps: number; index: number | null; onIndex: (i: number | null) => void }) {
  const s = index !== null ? stills[index] : undefined;
  return (
    <Dialog open={Boolean(s)} onOpenChange={(o) => !o && onIndex(null)}>
      <DialogContent
        className="w-auto max-w-[calc(100%-2rem)] gap-3 p-3 sm:max-w-none"
        onKeyDown={(e) => {
          if (index === null) return;
          if (e.key === "ArrowRight" && index < stills.length - 1) onIndex(index + 1);
          if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
        }}
      >
        <DialogTitle className="pr-8 text-sm">
          Frame {s?.frame ?? "?"}
          {s?.frame !== null && s?.frame !== undefined ? <span className="ml-2 font-normal text-muted-foreground">{(s.frame / fps).toFixed(2)} s</span> : null}
        </DialogTitle>
        {s ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links
          <img src={stableUrl(s.id, s.url)} alt={`Still at frame ${s.frame}`} className="max-h-[78vh] w-auto rounded-md bg-muted object-contain" />
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" disabled={!index} onClick={() => index && onIndex(index - 1)} aria-label="Previous still">
            <ChevronLeftIcon />
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {(index ?? 0) + 1} / {stills.length}
          </span>
          <Button variant="outline" size="sm" disabled={index === null || index >= stills.length - 1} onClick={() => index !== null && onIndex(index + 1)} aria-label="Next still">
            <ChevronRightIcon />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
