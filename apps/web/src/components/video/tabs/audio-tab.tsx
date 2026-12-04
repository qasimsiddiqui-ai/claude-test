"use client";

import { useState } from "react";
import { AudioLinesIcon, CircleCheckIcon, MicOffIcon, RefreshCwIcon, TriangleAlertIcon, WandSparklesIcon } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { queueJobAction } from "@/server/actions/video";
import { ActiveJob, formatMs, FreshBadge, Section } from "../bits";
import { VoicePicker } from "../sound-panel";
import { StageCheck } from "../stage-check";
import type { DetailLine } from "../types";
import { stableUrl, useVideo } from "../video-context";

const MIN_SCORE = 0.85;

export function AudioTab() {
  const { data, videoId, run } = useVideo();
  const [busy, setBusy] = useState<string | null>(null);
  const activeTts = data.jobs.some((j) => j.type === "tts" && (j.status === "queued" || j.status === "running"));
  const stale = data.lines.filter((l) => !l.fresh).length;

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key);
    await fn();
    setBusy(null);
  }

  const queueTts = (opts: { lineIds?: string[]; force?: boolean }, key: string) =>
    act(key, async () => {
      await run(() => queueJobAction(videoId, { type: "tts", ...opts }), { success: (r) => r.message });
    });

  const sceneOf = new Map((data.timeline?.scenes ?? []).map((s, i) => [s.sceneId, { n: i + 1, type: s.type }]));

  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="voice" />
      <Section
        title="Voice"
        description={
          data.silent
            ? "No narration: the Voice step is skipped and subtitles are timed at reading pace."
            : "The voice every clip is spoken in. Changing it marks the clips in another voice out of date."
        }
      >
        <VoicePicker />
      </Section>

      {!data.video.spec ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <AudioLinesIcon />
            </EmptyMedia>
            <EmptyTitle>No script yet</EmptyTitle>
            <EmptyDescription>Voice clips are made per script line. Write and save the script first.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : data.silent ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MicOffIcon />
            </EmptyMedia>
            <EmptyTitle>Voice is skipped</EmptyTitle>
            <EmptyDescription>This video has no narration, so it passes over the Voice step. Pick a voice above to add narration.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Section
          title="Voice clips"
          description={
            data.lines.length
              ? `${data.lines.length - stale} of ${data.lines.length} lines have an up-to-date clip. One clip per line; editing a line only remakes that clip.`
              : "The script has no lines."
          }
          actions={
            <>
              {stale > 0 ? (
                <Button size="sm" onClick={() => queueTts({}, "gen")} disabled={busy !== null || activeTts}>
                  {busy === "gen" ? <Spinner data-icon="inline-start" /> : <WandSparklesIcon data-icon="inline-start" />}
                  Generate voice
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => queueTts({ force: true }, "all")} disabled={busy !== null || activeTts || data.lines.length === 0}>
                {busy === "all" ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
                Regenerate all
              </Button>
              {data.audioComplete ? (
                <Badge variant="outline" className="h-7 border-emerald-500/30 px-2.5 text-emerald-700 dark:text-emerald-300">
                  <CircleCheckIcon data-icon="inline-start" />
                  All clips up to date
                </Badge>
              ) : null}
            </>
          }
        >
          <ActiveJob jobs={data.jobs} types={["tts"]} className="mb-4" />
          {data.lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add lines to the script to make voice clips.</p>
          ) : (
            <ol className="divide-y rounded-lg border">
              <li className="hidden grid-cols-[28px_88px_minmax(0,1.4fr)_minmax(0,1fr)_96px_32px] gap-3 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground lg:grid">
                <span>#</span>
                <span>Scene</span>
                <span>Line</span>
                <span>Clip</span>
                <span>Status</span>
                <span className="sr-only">Actions</span>
              </li>
              {data.lines.map((l, i) => (
                <LineRow
                  key={l.lineId}
                  line={l}
                  n={i + 1}
                  scene={sceneOf.get(l.sceneId)}
                  disabled={busy !== null || activeTts}
                  busy={busy === `line-${l.lineId}`}
                  onRegenerate={() => queueTts({ lineIds: [l.lineId], force: true }, `line-${l.lineId}`)}
                />
              ))}
            </ol>
          )}
          {!data.audioComplete && data.lines.length > 0 && !activeTts ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Clips are made on a worker. Moving the video into Voice queues them; &ldquo;Generate voice&rdquo; does it now.
            </p>
          ) : null}
        </Section>
      )}
    </div>
  );
}

function LineRow({
  line,
  n,
  scene,
  disabled,
  busy,
  onRegenerate,
}: {
  line: DetailLine;
  n: number;
  scene: { n: number; type: string } | undefined;
  disabled: boolean;
  busy: boolean;
  onRegenerate: () => void;
}) {
  const weak = line.transcriptScore !== null && line.transcriptScore < MIN_SCORE;
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)_32px] items-start gap-x-3 gap-y-2 px-3 py-3 lg:grid-cols-[28px_88px_minmax(0,1.4fr)_minmax(0,1fr)_96px_32px] lg:items-center">
      <span className="pt-0.5 font-mono text-xs text-muted-foreground tabular-nums lg:pt-0">{n}</span>
      <span className="text-xs text-muted-foreground lg:order-none">
        {scene ? (
          <>
            <span className="tabular-nums">Scene {scene.n}</span>
            <span className="block truncate">{scene.type}</span>
          </>
        ) : (
          "–"
        )}
      </span>
      <div className="col-start-2 min-w-0 lg:col-start-auto">
        <p className="text-sm">{line.plain}</p>
        {line.transcript !== null ? (
          <p className={cn("mt-1 flex items-start gap-1 text-xs", weak ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
            {weak ? <TriangleAlertIcon className="mt-px size-3 shrink-0" /> : null}
            <span>
              Heard: &ldquo;{line.transcript}&rdquo;
              {line.transcriptScore !== null ? <span className="ml-1 font-medium tabular-nums">{Math.round(line.transcriptScore * 100)}% match</span> : null}
            </span>
          </p>
        ) : null}
      </div>
      <div className="col-start-2 min-w-0 lg:col-start-auto">
        {line.clip ? (
          <div className="flex items-center gap-2">
            <audio controls preload="none" src={stableUrl(line.clip.id, line.clip.url)} className="h-8 w-full min-w-0" aria-label={`Clip for line ${n}`} />
            <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{formatMs(line.clip.durationMs)}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">No clip yet</span>
        )}
      </div>
      <div className="col-start-2 lg:col-start-auto">
        {line.clip ? <FreshBadge fresh={line.fresh} staleLabel="Stale" /> : <Badge variant="outline">Missing</Badge>}
      </div>
      <div className="col-start-3 row-start-1 lg:col-start-auto lg:row-start-auto">
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-sm" onClick={onRegenerate} disabled={disabled} aria-label={`Regenerate line ${n}`} />}>
            {busy ? <Spinner /> : <RefreshCwIcon />}
          </TooltipTrigger>
          <TooltipContent>Regenerate this line</TooltipContent>
        </Tooltip>
      </div>
    </li>
  );
}
