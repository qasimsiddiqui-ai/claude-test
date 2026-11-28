"use client";

import { useState } from "react";
import { breakSubtitle, newId, stripMarkup, SUB_MAX_CHARS, SUB_MAX_LINES } from "@studio/video-spec";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { IssueIcon, IssueList } from "../bits";
import type { DraftLine, DraftScene, Issue, SceneTypeInfo } from "../types";
import { JsonField } from "./json-field";
import { countBySeverity, move, sceneFields, SHARED_KEYS, withFields, type IssueIndex } from "./model";

const MAX = SUB_MAX_CHARS * SUB_MAX_LINES;
const NO_CUE = "__none__";

export function SceneCard({
  scene,
  index,
  count,
  sceneTypes,
  issues,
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
  onChange: (s: DraftScene) => void;
  onTypeChange: (type: string) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [fieldsOpen, setFieldsOpen] = useState(false);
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
    <article id={`scene-${scene.id}`} className={cn("rounded-xl border bg-card scroll-mt-24", errors ? "border-destructive/40" : "")} aria-label={`Scene ${index + 1}`}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <CollapsibleTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={open ? `Collapse scene ${index + 1}` : `Expand scene ${index + 1}`} />}
          >
            {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </CollapsibleTrigger>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{String(index + 1).padStart(2, "0")}</span>
          <Select items={typeItems} value={scene.type || null} onValueChange={(v) => v && onTypeChange(String(v))}>
            <SelectTrigger size="sm" className="min-w-32" aria-label={`Scene ${index + 1} type`}>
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
          {summary ? <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground sm:block">{stripMarkup(summary).replace(/\n/g, " ")}</span> : <span className="flex-1" />}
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
              {scene.lines.map((line, i) => (
                <LineRow
                  key={line.id}
                  line={line}
                  index={i}
                  count={scene.lines.length}
                  cues={info?.cues ?? null}
                  issues={issues.byLine.get(line.id) ?? []}
                  onText={(text) => setLine(i, { text })}
                  onCue={(cue) => setLine(i, { cue })}
                  onMove={(dir) => setLines(move(scene.lines, i, i + dir))}
                  onRemove={() => setLines(scene.lines.filter((_, j) => j !== i))}
                />
              ))}
            </ol>
            <div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLines([...scene.lines, { id: newId("ln"), text: "" }]);
                }}
              >
                <PlusIcon data-icon="inline-start" />
                Add line
              </Button>
            </div>

            <Collapsible open={fieldsOpen} onOpenChange={setFieldsOpen} className="rounded-lg border bg-muted/20">
              <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
                {fieldsOpen ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
                Scene fields
                <span className="font-normal text-muted-foreground">
                  {Object.keys(fields).length ? Object.keys(fields).join(", ") : "none set"}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="grid gap-3 px-3 pb-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
                  <JsonField
                    label={`Scene ${index + 1} fields (JSON)`}
                    value={fields}
                    rows={8}
                    check={(v) => {
                      const bad = Object.keys(v as object).filter((k) => SHARED_KEYS.has(k));
                      return bad.length ? `Edit ${bad.join(", ")} outside this box.` : null;
                    }}
                    onChange={(f) => onChange(withFields(scene, f))}
                  />
                  {info?.fields.length ? (
                    <dl className="max-h-72 space-y-1.5 overflow-y-auto text-xs">
                      {info.fields.map((f) => (
                        <div key={f.name}>
                          <dt className="font-mono font-medium">
                            {f.name}
                            {f.required ? <span className="ml-1 font-sans font-normal text-destructive">required</span> : null}
                          </dt>
                          {f.description ? <dd className="text-muted-foreground">{f.description}</dd> : null}
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </div>
              </CollapsibleContent>
            </Collapsible>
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
    <li id={`line-${line.id}`} className="group/line flex items-start gap-2 scroll-mt-24">
      <span className="mt-2 w-4 shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <div className="relative">
          <Textarea
            value={line.text}
            rows={1}
            onChange={(e) => onText(e.target.value)}
            aria-label={`Line ${index + 1}`}
            aria-invalid={errors > 0 || !fits}
            placeholder="What is said and shown as one subtitle"
            className="min-h-8 resize-none py-1.5 pr-16"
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
      <div className="flex shrink-0 items-center opacity-60 transition-opacity group-focus-within/line:opacity-100 group-hover/line:opacity-100">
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
    </li>
  );
}
