"use client";

import { useState } from "react";
import { breakSubtitle, newId, stripMarkup, SUB_MAX_CHARS, SUB_MAX_LINES, type SceneTiming } from "@studio/video-spec";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon, PauseIcon, PlayIcon, PlusIcon, Trash2Icon, Volume2Icon, XIcon } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatMs, IssueIcon, IssueList } from "../bits";
import type { DraftLine, DraftScene, Issue, SceneTypeInfo } from "../types";
import { FieldsForm } from "./fields-form";
import { JsonDisclosure } from "./json-field";
import { MarkedTextarea } from "./marked-text";
import { countBySeverity, move, sceneFields, SHARED_KEYS, withFields, type IssueIndex } from "./model";

const MAX = SUB_MAX_CHARS * SUB_MAX_LINES;
const NO_CUE = "__none__";

/** Where the scene is in the preview, and how to move the preview there. */
export type ScenePlayback = {
  timing: SceneTiming | null;
  fps: number;
  /** The preview is playing this scene; `lineId` is the line being spoken. */
  active: boolean;
  lineId: string | null;
  playing: boolean;
  seek: (frame: number, opts?: { play?: boolean }) => void;
};

/** Voice clips of the lines that have a current one. */
export type LineClips = { has: (lineId: string) => boolean; playing: string | null; toggle: (lineId: string) => void };

export function SceneCard({
  scene,
  index,
  count,
  sceneTypes,
  issues,
  playback,
  clips,
  onChange,
  onTypeChange,
  onMove,
  onRemove,
}: {
  scene: DraftScene;
  index: number;
  count: number;
  sceneTypes: SceneTypeInfo[];
  issues: IssueIndex;
  playback: ScenePlayback;
  clips: LineClips;
  onChange: (s: DraftScene) => void;
  onTypeChange: (type: string) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(true);
  const info = sceneTypes.find((t) => t.type === scene.type);
  const sceneIssues = issues.byScene.get(scene.id) ?? [];
  const ownIssues = sceneIssues.filter((i) => !i.lineId);
  const { errors, warnings } = countBySeverity(sceneIssues);
  const typeItems = [
    ...sceneTypes.map((t) => ({ value: t.type, label: t.type })),
    ...(info || !scene.type ? [] : [{ value: scene.type, label: `${scene.type} (unknown)` }]),
  ];
  const fields = sceneFields(scene);
  const summary = typeof fields.kicker === "string" ? fields.kicker : typeof fields.title === "string" ? fields.title : null;
  const formFields = info?.fields ?? [];
  const known = new Set(formFields.map((f) => f.name));
  const extra = Object.keys(fields).filter((k) => !known.has(k));
  const { timing, fps } = playback;
  const at = (frame: number) => formatMs((frame / fps) * 1000);

  const setLines = (lines: DraftLine[]) => onChange({ ...scene, lines });
  const setLine = (i: number, patch: Partial<DraftLine>) => {
    const lines = scene.lines.map((l, j) => {
      if (j !== i) return l;
      const next = { ...l, ...patch } as DraftLine;
      if (patch.cue === undefined && "cue" in patch) delete next.cue;
      return next;
    });
    setLines(lines);
  };

  return (
    <article
      id={`scene-${scene.id}`}
      className={cn(
        "@container scroll-mt-24 rounded-xl border bg-card transition-shadow",
        errors ? "border-destructive/40" : "",
        playback.active && "ring-2 ring-primary/60",
      )}
      aria-label={`Scene ${index + 1}`}
      aria-current={playback.active && playback.playing ? "step" : undefined}
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <CollapsibleTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={open ? `Collapse scene ${index + 1}` : `Expand scene ${index + 1}`} />}
          >
            {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </CollapsibleTrigger>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{String(index + 1).padStart(2, "0")}</span>
          <Select items={typeItems} value={scene.type || null} onValueChange={(v) => v && onTypeChange(String(v))}>
            <SelectTrigger size="sm" className="min-w-28" aria-label={`Scene ${index + 1} type`}>
              <SelectValue placeholder="Scene type" />
            </SelectTrigger>
            <SelectContent>
              {typeItems.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {timing ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => playback.seek(timing.startFrame, { play: true })}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-md px-1.5 font-mono text-[11px] tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                      playback.active ? "text-primary" : "text-muted-foreground",
                    )}
                    aria-label={`Play scene ${index + 1} in the preview, ${at(timing.startFrame)} to ${at(timing.endFrame)}`}
                  />
                }
              >
                <PlayIcon className="size-3" />
                {at(timing.startFrame)}–{at(timing.endFrame)}
              </TooltipTrigger>
              <TooltipContent>Play this scene in the preview</TooltipContent>
            </Tooltip>
          ) : null}
          {summary ? <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground @xl:block">{stripMarkup(summary).replace(/\n/g, " ")}</span> : <span className="flex-1" />}
          <span className="ml-auto flex items-center gap-1.5">
            {errors ? <Badge variant="destructive">{errors} error{errors > 1 ? "s" : ""}</Badge> : null}
            {warnings ? (
              <Badge variant="outline" className="border-amber-500/30 text-amber-700 dark:text-amber-300">
                {warnings} warning{warnings > 1 ? "s" : ""}
              </Badge>
            ) : null}
            <Button variant="ghost" size="icon-sm" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move scene ${index + 1} up`}>
              <ArrowUpIcon />
            </Button>
            <Button variant="ghost" size="icon-sm" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move scene ${index + 1} down`}>
              <ArrowDownIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={count <= 1}
              onClick={onRemove}
              aria-label={`Remove scene ${index + 1}`}
            >
              <Trash2Icon />
            </Button>
          </span>
        </header>
        <CollapsibleContent>
          <div className="flex flex-col gap-3 p-3">
            {info?.description ? <p className="text-xs text-muted-foreground">{info.description}</p> : null}
            {ownIssues.length ? <IssueList issues={ownIssues} className="rounded-lg bg-muted/40 px-3 py-2" /> : null}

            <ol className="flex flex-col gap-2" aria-label="Lines">
              {scene.lines.map((line, i) => {
                const lineTiming = timing?.lines.find((l) => l.lineId === line.id);
                return (
                  <LineRow
                    key={line.id}
                    line={line}
                    index={i}
                    count={scene.lines.length}
                    cues={info?.cues ?? null}
                    issues={issues.byLine.get(line.id) ?? []}
                    speaking={playback.playing && playback.lineId === line.id}
                    clip={clips.has(line.id) ? { playing: clips.playing === line.id, toggle: () => clips.toggle(line.id) } : null}
                    onFocus={() => {
                      if (lineTiming && !playback.playing) playback.seek(lineTiming.startFrame + 1);
                    }}
                    onText={(text) => setLine(i, { text })}
                    onCue={(cue) => setLine(i, { cue })}
                    onMove={(dir) => setLines(move(scene.lines, i, i + dir))}
                    onRemove={() => setLines(scene.lines.filter((_, j) => j !== i))}
                  />
                );
              })}
            </ol>
            <div>
              <Button variant="ghost" size="sm" onClick={() => setLines([...scene.lines, { id: newId("ln"), text: "" }])}>
                <PlusIcon data-icon="inline-start" />
                Add line
              </Button>
            </div>

            {formFields.length ? (
              <div className="border-t pt-3">
                <FieldsForm fields={formFields} value={fields} onChange={(f) => onChange(withFields(scene, f))} idPrefix={`f-${scene.id}`} />
              </div>
            ) : null}

            <JsonDisclosure
              hint={extra.length ? `also sets ${extra.join(", ")}` : formFields.length ? "every scene field as JSON" : Object.keys(fields).join(", ") || "none set"}
              label={`Scene ${index + 1} fields (JSON)`}
              value={fields}
              rows={8}
              check={(v) => {
                const bad = Object.keys(v as object).filter((k) => SHARED_KEYS.has(k));
                return bad.length ? `Edit ${bad.join(", ")} outside this box.` : null;
              }}
              onChange={(f) => onChange(withFields(scene, f))}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </article>
  );
}

function LineRow({
  line,
  index,
  count,
  cues,
  issues,
  speaking,
  clip,
  onFocus,
  onText,
  onCue,
  onMove,
  onRemove,
}: {
  line: DraftLine;
  index: number;
  count: number;
  cues: string[] | null;
  issues: Issue[];
  speaking: boolean;
  clip: { playing: boolean; toggle: () => void } | null;
  onFocus: () => void;
  onText: (t: string) => void;
  onCue: (c: string | undefined) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const plainLen = stripMarkup(line.text).replace(/\n/g, "").length;
  const fits = breakSubtitle(line.text).ok;
  const { errors } = countBySeverity(issues);
  const cueItems = cues ? [{ value: NO_CUE, label: "No cue" }, ...cues.map((c) => ({ value: c, label: c }))] : [];
  return (
    <li id={`line-${line.id}`} className="group/line flex scroll-mt-24 flex-wrap items-start gap-x-2 gap-y-1 @md:flex-nowrap">
      <span
        className={cn(
          "mt-2 flex w-4 shrink-0 justify-end font-mono text-[11px] tabular-nums",
          speaking ? "text-primary" : "text-muted-foreground",
        )}
        aria-label={speaking ? `Line ${index + 1}, speaking now` : undefined}
      >
        {speaking ? <Volume2Icon className="size-3.5 animate-pulse" /> : index + 1}
      </span>
      <div className="min-w-0 flex-1 basis-[calc(100%-1.5rem)] @md:basis-auto">
        <div className="relative">
          <MarkedTextarea
            value={line.text}
            rows={1}
            onFocus={onFocus}
            onChange={(e) => onText(e.target.value)}
            aria-label={`Line ${index + 1}`}
            aria-invalid={errors > 0 || !fits}
            placeholder="What is said and shown as one subtitle"
            className={cn("pr-16", speaking && "border-primary/60 bg-primary/5")}
          />
          <span
            className={cn(
              "pointer-events-none absolute top-2 right-2.5 font-mono text-[11px] tabular-nums",
              !fits ? "text-destructive" : plainLen > MAX - 8 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
            )}
            aria-label={`${plainLen} of ${MAX} characters`}
          >
            {plainLen}/{MAX}
          </span>
        </div>
        {issues.length ? (
          <ul className="mt-1 space-y-0.5">
            {issues.map((i, n) => (
              <li key={n} className="flex gap-1.5 text-xs">
                <IssueIcon severity={i.severity} className="mt-px size-3" />
                <span className={i.severity === "error" ? "text-destructive" : "text-amber-700 dark:text-amber-300"}>{i.message}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="ml-6 flex shrink-0 items-center gap-1 @md:ml-0">
        {cues ? (
          <Select items={cueItems} value={line.cue ?? NO_CUE} onValueChange={(v) => onCue(!v || v === NO_CUE ? undefined : String(v))}>
            <Tooltip>
              <TooltipTrigger render={<SelectTrigger size="sm" className="w-24 shrink-0 text-xs" aria-label={`Line ${index + 1} cue`} />}>
                <SelectValue />
              </TooltipTrigger>
              <TooltipContent>Moves a visual beat of the scene to this line</TooltipContent>
            </Tooltip>
            <SelectContent>
              {cueItems.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {clip ? (
          <Button variant="ghost" size="icon-xs" onClick={clip.toggle} aria-label={clip.playing ? `Stop line ${index + 1} voice` : `Play line ${index + 1} voice`} aria-pressed={clip.playing}>
            {clip.playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
        ) : (
          <span className="size-6" aria-hidden />
        )}
        <div className="flex items-center opacity-60 transition-opacity group-focus-within/line:opacity-100 group-hover/line:opacity-100">
          <Button variant="ghost" size="icon-xs" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move line ${index + 1} up`}>
            <ArrowUpIcon />
          </Button>
          <Button variant="ghost" size="icon-xs" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move line ${index + 1} down`}>
            <ArrowDownIcon />
          </Button>
          <Button variant="ghost" size="icon-xs" disabled={count <= 1} onClick={onRemove} aria-label={`Remove line ${index + 1}`} className="hover:text-destructive">
            <XIcon />
          </Button>
        </div>
      </div>
    </li>
  );
}
