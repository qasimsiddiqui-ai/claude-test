"use client";

import { useState } from "react";
import { AudioLinesIcon, CircleCheckIcon, MicOffIcon, RefreshCwIcon, TriangleAlertIcon, WandSparklesIcon } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { markReviewedAction, queueJobAction, setVoiceAction } from "@/server/actions/video";
import { ActiveJob, formatMs, FreshBadge, Section } from "../bits";
import { StageCheck } from "../stage-check";
import type { DetailLine } from "../types";
import { stableUrl, useVideo } from "../video-context";

const MIN_SCORE = 0.85;
const BUILTIN_PROVIDERS = ["chatterbox", "kokoro"];

type Mode = "default" | "silent" | "custom";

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
      <StageCheck stage="audio" />
      <VoicePicker />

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
            <EmptyTitle>This video has no voice</EmptyTitle>
            <EmptyDescription>Subtitles are timed at reading pace. Pick a voice above to add narration.</EmptyDescription>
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
                data.audioReviewed ? (
                  <Badge variant="outline" className="h-7 border-emerald-500/30 px-2.5 text-emerald-700 dark:text-emerald-300">
                    <CircleCheckIcon data-icon="inline-start" />
                    Reviewed
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => act("review", async () => void (await run(() => markReviewedAction(videoId, "audio"), { success: "Audio marked as reviewed." })))}
                  >
                    {busy === "review" ? <Spinner data-icon="inline-start" /> : <CircleCheckIcon data-icon="inline-start" />}
                    Mark audio reviewed
                  </Button>
                )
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
              Clips are made on the PC worker. Moving the card into Audio queues them automatically; &ldquo;Generate voice&rdquo; does it now.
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

function VoicePicker() {
  const { data, videoId, run, voices } = useVideo();
  const explicit = data.video.voice as { provider?: string; voiceId?: string } | null;
  const currentMode: Mode = !explicit?.provider ? "default" : explicit.provider === "none" ? "silent" : "custom";
  const resolved = data.voice as { provider: string; voiceId: string } | null;

  const [mode, setMode] = useState<Mode>(currentMode);
  const [provider, setProvider] = useState(explicit?.provider && explicit.provider !== "none" ? explicit.provider : (resolved?.provider ?? "chatterbox"));
  const [voiceId, setVoiceId] = useState(explicit?.voiceId && explicit.provider !== "none" ? explicit.voiceId : (resolved?.voiceId ?? "default"));
  const [saving, setSaving] = useState(false);

  const providers = [...new Set([...voices.map((v) => v.provider), ...BUILTIN_PROVIDERS, provider])];
  const providerVoices = voices.filter((v) => v.provider === provider);
  const changed =
    mode !== currentMode || (mode === "custom" && (provider !== explicit?.provider || voiceId.trim() !== (explicit?.voiceId ?? "")));

  const modeItems = [
    { value: "default", label: "Workspace default" },
    { value: "custom", label: "Choose a voice" },
    { value: "silent", label: "No voice" },
  ];

  async function apply() {
    setSaving(true);
    await run(() => setVoiceAction(videoId, mode === "default" ? null : mode === "silent" ? "silent" : { provider, voiceId: voiceId.trim() }), {
      success: "Voice updated. Lines with another voice now show as stale.",
    });
    setSaving(false);
  }

  return (
    <Section
      title="Voice"
      description={
        data.silent ? "No narration: subtitles only." : resolved ? `Speaking with ${resolved.provider} / ${resolved.voiceId}${currentMode === "default" ? " (workspace default)" : ""}.` : undefined
      }
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field className="w-full sm:w-48">
          <FieldLabel>Voice for this video</FieldLabel>
          <Select items={modeItems} value={mode} onValueChange={(v) => v && setMode(v as Mode)}>
            <SelectTrigger className="w-full" aria-label="Voice mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {modeItems.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {mode === "custom" ? (
          <>
            <Field className="w-full sm:w-40">
              <FieldLabel>Provider</FieldLabel>
              <Select items={providers.map((p) => ({ value: p, label: p }))} value={provider} onValueChange={(v) => v && setProvider(String(v))}>
                <SelectTrigger className="w-full" aria-label="Voice provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providers.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="w-full sm:w-56">
              <FieldLabel htmlFor="voice-id">Voice</FieldLabel>
              {providerVoices.length ? (
                <Select
                  items={providerVoices.map((v) => ({ value: v.id, label: v.name }))}
                  value={voiceId}
                  onValueChange={(v) => v && setVoiceId(String(v))}
                >
                  <SelectTrigger id="voice-id" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {providerVoices.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                        {v.language ? <span className="text-muted-foreground">{v.language}</span> : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input id="voice-id" value={voiceId} onChange={(e) => setVoiceId(e.target.value)} placeholder="Voice id" />
              )}
            </Field>
          </>
        ) : null}
        <Button onClick={apply} disabled={!changed || saving || (mode === "custom" && !voiceId.trim())}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Apply
        </Button>
      </div>
      {voices.length === 0 && mode === "custom" ? (
        <p className="mt-2 text-xs text-muted-foreground">No PC has reported its voices yet, so type the voice id the worker uses.</p>
      ) : null}
    </Section>
  );
}
