"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenIcon,
  BotIcon,
  BracesIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  FileTextIcon,
  ImagesIcon,
  ListIcon,
  PlusIcon,
  SparklesIcon,
  TextIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { queueJobAction, saveScriptAction, validateScriptAction } from "@/server/actions/video";
import { ActiveJob, IssueIcon, Section } from "../bits";
import { Markdown } from "../markdown";
import { usePreview, VideoPreview, type Playhead, type PreviewController, type PreviewState } from "../preview";
import { FieldsForm } from "../script/fields-form";
import { JsonDisclosure } from "../script/json-field";
import { changeType, countBySeverity, indexIssues, move, newScene, pathLabel, pretty, toDraft } from "../script/model";
import { ReadView } from "../script/read-view";
import { SceneCard, type LineClips, type ScenePlayback } from "../script/scene-card";
import { SoundPanel } from "../sound-panel";
import { StageCheck } from "../stage-check";
import type { DraftScene, DraftSpec, StyleInfo, Issue } from "../types";
import { useVideo } from "../video-context";

type Validation = { issues: Issue[]; estimatedSeconds: number | null; checking: boolean; failed?: string };
type Mode = "scenes" | "read" | "json";

export function ScriptTab() {
  const { data, styleInfo } = useVideo();
  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="script" />
      <SoundPanel />
      {styleInfo ? (
        <ScriptEditor styleInfo={styleInfo} />
      ) : (
        <Alert variant="destructive">
          <AlertTitle>Style not installed</AlertTitle>
          <AlertDescription>
            This video uses {data.video.styleId} v{data.video.styleVersion}, which this app does not have. The script cannot be edited here.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ScriptEditor({ styleInfo }: { styleInfo: StyleInfo }) {
  const { data, videoId, run } = useVideo();
  const saved = data.video.spec;
  const savedKey = JSON.stringify(saved ?? null);

  const [base, setBase] = useState(savedKey);
  const [draft, setDraft] = useState<DraftSpec | null>(() => toDraft(saved));
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<Mode>("scenes");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState<{ issues: Issue[]; structural: boolean } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [validation, setValidation] = useState<Validation>({ issues: data.specIssues, estimatedSeconds: data.estimatedSeconds, checking: false });

  // Someone else saved (Claude, another tab): take it if nothing is being edited here.
  if (base !== savedKey) {
    setBase(savedKey);
    if (!dirty) {
      setDraft(toDraft(saved));
      if (mode === "json") setJsonText(pretty(saved ?? {}));
    }
  }

  // Live validation, debounced.
  const draftKey = useMemo(() => (draft ? JSON.stringify(draft) : null), [draft]);
  const seq = useRef(0);
  useEffect(() => {
    if (!draftKey) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setValidation((v) => ({ ...v, checking: true }));
      try {
        const r = await validateScriptAction(videoId, JSON.parse(draftKey));
        if (n !== seq.current) return;
        if (r.ok) setValidation({ issues: r.issues, estimatedSeconds: r.estimatedSeconds, checking: false });
        else setValidation((v) => ({ ...v, checking: false, failed: r.error }));
      } catch {
        if (n === seq.current) setValidation((v) => ({ ...v, checking: false, failed: "Could not check the script." }));
      }
    }, 450);
    return () => clearTimeout(t);
  }, [draftKey, videoId]);

  // Live preview of the draft, unsaved edits included.
  const preview = usePreview(draft);
  const controller = useRef<PreviewController | null>(null);
  const [head, setHead] = useState<Playhead>({ frame: 0, sceneId: null, lineId: null, playing: false });
  const [previewOpen, setPreviewOpen] = useState(true);
  const lineClips = useLineClips(preview.clips);
  const timeline = preview.stale ? null : (preview.playable?.timeline ?? null);
  const seek = useCallback((frame: number, opts?: { play?: boolean }) => controller.current?.seek(frame, opts), []);

  const edit = (next: DraftSpec) => {
    setDraft(next);
    setDirty(true);
    setBlocked(null);
  };
  const setScenes = (fn: (s: DraftScene[]) => DraftScene[]) => draft && edit({ ...draft, scenes: fn(draft.scenes) });

  const issues = validation.issues;
  const index = useMemo(() => indexIssues(issues, draft), [issues, draft]);
  const { errors, warnings } = countBySeverity(issues);

  function start(from: "starter" | "example") {
    const d = toDraft(structuredClone(from === "starter" ? styleInfo.starter : styleInfo.example));
    if (!d) return;
    // The example comes from another video: keep its structure, give it this video's title.
    if (d.meta && typeof d.meta === "object") d.meta = { ...d.meta, title: data.video.title };
    edit(d);
  }

  function switchMode(next: Mode) {
    if (next === mode) return;
    if (next === "json") {
      setJsonText(pretty(draft ?? {}));
      setJsonError(null);
      setMode("json");
      return;
    }
    if (mode === "json" && jsonError) {
      toast.error("Fix the JSON first, then switch views.");
      return;
    }
    setMode(next);
  }

  async function save(allowErrors = false) {
    if (!draft) return;
    if (mode === "json" && jsonError) {
      toast.error("The JSON does not parse. Fix it before saving.");
      return;
    }
    setSaving(true);
    const r = await run(() => saveScriptAction(videoId, draft, { allowErrors }), { quiet: false });
    setSaving(false);
    if (!r.ok) return;
    setValidation((v) => ({ ...v, issues: r.issues }));
    if (r.saved) {
      setDirty(false);
      setBlocked(null);
      const e = countBySeverity(r.issues);
      toast.success(e.errors ? `Saved as a draft with ${e.errors} error${e.errors > 1 ? "s" : ""}.` : "Script saved.");
    } else {
      setBlocked({ issues: r.issues.filter((i) => i.severity === "error"), structural: r.issues.some((i) => i.severity === "error" && i.code.startsWith("schema.")) });
    }
  }

  // Ctrl/Cmd+S saves (when there is something to save).
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = () => {
      if (dirty && !saving) void save(false);
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function previewStills() {
    await run(() => queueJobAction(videoId, { type: "stills" }), { success: (r) => r.message });
  }

  function focusIssue(i: Issue) {
    if (mode !== "scenes") switchMode("scenes");
    // After a mode switch the cards render on the next frame.
    requestAnimationFrame(() => {
      const target = i.lineId ? document.getElementById(`line-${i.lineId}`) : i.sceneId ? document.getElementById(`scene-${i.sceneId}`) : null;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.querySelector<HTMLElement>("textarea, input")?.focus({ preventScroll: true });
    });
  }

  if (!draft) {
    return (
      <div className="flex flex-col gap-4">
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileTextIcon />
            </EmptyMedia>
            <EmptyTitle>No script yet</EmptyTitle>
            <EmptyDescription>
              Ask Claude to write it (it reads the brief and the {styleInfo.name} guide and fixes what validation reports), or start from a template and
              write it here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">
            <Button onClick={() => start("starter")}>
              <SparklesIcon data-icon="inline-start" />
              Start from template
            </Button>
            <Button variant="outline" onClick={() => start("example")}>
              Start from the example
            </Button>
            <Button variant="ghost" onClick={() => setGuideOpen((o) => !o)} aria-expanded={guideOpen}>
              <BookOpenIcon data-icon="inline-start" />
              Writing guide
            </Button>
          </EmptyContent>
        </Empty>
        <GuidePanel styleInfo={styleInfo} open={guideOpen} onOpenChange={setGuideOpen} />
      </div>
    );
  }

  const staleHint = errors ? `Fix ${errors} error${errors === 1 ? "" : "s"} to update it.` : undefined;
  const playback = (sceneId: string): ScenePlayback => ({
    timing: timeline?.scenes.find((s) => s.sceneId === sceneId) ?? null,
    fps: timeline?.fps ?? 30,
    active: head.sceneId === sceneId && (head.playing || head.frame > 0),
    lineId: head.sceneId === sceneId ? head.lineId : null,
    playing: head.playing,
    seek,
  });

  return (
    <div className="@container flex flex-col gap-4">

      <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 px-3 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <ToggleGroup value={[mode]} onValueChange={(v) => v[0] && switchMode(v[0] as Mode)} variant="outline" size="sm" aria-label="Editor view">
          <ToggleGroupItem value="scenes" aria-label="Scene editor" title="Scenes">
            <ListIcon />
            <span className="hidden @5xl:inline">Scenes</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="read" aria-label="Read the narration" title="Read">
            <TextIcon />
            <span className="hidden @5xl:inline">Read</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="json" aria-label="Whole script as JSON" title="JSON">
            <BracesIcon />
            <span className="hidden @5xl:inline">JSON</span>
          </ToggleGroupItem>
        </ToggleGroup>
        {mode === "scenes" ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <PlusIcon data-icon="inline-start" />
              Add scene
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-72">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Scene type</DropdownMenuLabel>
                {styleInfo.sceneTypes.map((t) => (
                  <DropdownMenuItem key={t.type} onClick={() => setScenes((s) => [...s, newScene(t, t.type)])} className="flex-col items-start gap-0">
                    <span className="font-medium">{t.type}</span>
                    {t.description ? <span className="text-xs text-muted-foreground">{t.description}</span> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button variant="ghost" size="sm" onClick={() => setGuideOpen((o) => !o)} aria-expanded={guideOpen}>
          <BookOpenIcon data-icon="inline-start" />
          Guide
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={previewStills}
          disabled={dirty || errors > 0 || !data.video.spec}
          title={dirty ? "Save the script first" : errors ? "Fix the errors first" : "Render one still per scene on a worker"}
        >
          <ImagesIcon data-icon="inline-start" />
          Stills
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <ValidationStatus checking={validation.checking} errors={errors} warnings={warnings} failed={validation.failed} />
          {dirty ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(toDraft(saved));
                setDirty(false);
                setBlocked(null);
                setJsonError(null);
                if (mode === "json") setJsonText(pretty(saved ?? {}));
              }}
            >
              Discard
            </Button>
          ) : null}
          <Button size="sm" onClick={() => save(false)} disabled={saving || !dirty} title="Save (Ctrl+S or ⌘S)">
            {saving ? <Spinner data-icon="inline-start" /> : null}
            {dirty ? "Save script" : "Saved"}
          </Button>
        </div>
      </div>

      {blocked ? (
        <Alert variant="destructive">
          <AlertTitle>Not saved: {blocked.issues.length} error{blocked.issues.length === 1 ? "" : "s"}</AlertTitle>
          <AlertDescription className="flex flex-col gap-2">
            {blocked.structural ? (
              <span>The script does not match the {styleInfo.name} schema, so it cannot be stored. Fix the errors marked below.</span>
            ) : (
              <>
                <span>The script breaks some of the style&apos;s rules. Fix them, or save it as a draft and come back later; a draft cannot leave Script.</span>
                <Button size="sm" variant="outline" className="self-start" onClick={() => save(true)} disabled={saving}>
                  Save as draft
                </Button>
              </>
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <ActiveJob jobs={data.jobs} types={["stills"]} />

      <div className="grid items-start gap-4 @2xl:grid-cols-[minmax(0,1fr)_200px] @4xl:grid-cols-[minmax(0,1fr)_280px] @6xl:grid-cols-[minmax(0,1fr)_340px]">
        <PreviewPanel
          preview={preview}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          controller={controller}
          onPlayhead={setHead}
          staleHint={staleHint}
          dirty={dirty}
        />

        <div className="@container flex min-w-0 flex-col gap-4">
          <div className="grid items-start gap-4 @2xl:grid-cols-2">
            <LengthMeter styleInfo={styleInfo} seconds={validation.estimatedSeconds} />
            <IssuesPanel issues={issues} draft={draft} onPick={focusIssue} />
          </div>

          <GuidePanel styleInfo={styleInfo} open={guideOpen} onOpenChange={setGuideOpen} />

          {mode === "json" ? (
            <Section title="Whole script as JSON" description="The full spec. Changes apply as soon as the JSON parses; ids keep audio clips attached to their lines.">
              <Textarea
                value={jsonText}
                spellCheck={false}
                aria-label="Script JSON"
                aria-invalid={Boolean(jsonError)}
                className="min-h-[480px] font-mono text-xs leading-relaxed"
                onChange={(e) => {
                  const t = e.target.value;
                  setJsonText(t);
                  try {
                    const parsed = toDraft(JSON.parse(t));
                    if (!parsed) {
                      setJsonError('The script needs a "scenes" array.');
                      return;
                    }
                    setJsonError(null);
                    edit(parsed);
                  } catch (err) {
                    setJsonError((err as Error).message);
                  }
                }}
              />
              {jsonError ? (
                <p className="mt-1.5 font-mono text-xs text-destructive" role="alert">
                  {jsonError}
                </p>
              ) : null}
            </Section>
          ) : mode === "read" ? (
            <ReadView draft={draft} timeline={timeline} lineId={head.lineId} playing={head.playing} onPickLine={(f) => seek(f + 1, { play: true })} />
          ) : (
            <div className="flex flex-col gap-3">
              {draft.scenes.map((scene, i) => (
                <SceneCard
                  key={scene.id}
                  scene={scene}
                  index={i}
                  count={draft.scenes.length}
                  sceneTypes={styleInfo.sceneTypes}
                  issues={index}
                  playback={playback(scene.id)}
                  clips={lineClips}
                  onChange={(s) => setScenes((all) => all.map((x) => (x.id === scene.id ? s : x)))}
                  onTypeChange={(type) => setScenes((all) => all.map((x) => (x.id === scene.id ? changeType(x, styleInfo.sceneTypes.find((t) => t.type === type), type) : x)))}
                  onMove={(dir) => setScenes((all) => move(all, i, i + dir))}
                  onRemove={() => setScenes((all) => all.filter((x) => x.id !== scene.id))}
                />
              ))}
              <VideoSettings styleInfo={styleInfo} draft={draft} generalIssues={index.general.length} onChange={(meta) => edit({ ...draft, meta })} />
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <BotIcon className="size-3.5 shrink-0" />
                Claude can rewrite the script through MCP; your unsaved edits here are kept until you save or discard them.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The live preview. Beside the editor (sticky) when the tab is wide enough;
 * above it and collapsible when it is not (phones, or a narrow main area).
 */
function PreviewPanel({
  preview,
  open,
  onOpenChange,
  controller,
  onPlayhead,
  staleHint,
  dirty,
}: {
  preview: PreviewState;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  controller: React.RefObject<PreviewController | null>;
  onPlayhead: (p: Playhead) => void;
  staleHint?: string;
  dirty: boolean;
}) {
  const what = dirty ? "includes unsaved edits" : "the saved script";
  return (
    <aside className="rounded-xl border bg-card @2xl:sticky @2xl:top-16 @2xl:order-last @2xl:border-0 @2xl:bg-transparent" aria-label="Preview">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-left text-sm font-medium outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 @2xl:hidden"
      >
        {open ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
        Preview
        <span className="truncate text-xs font-normal text-muted-foreground">{what}</span>
      </button>
      <div className={cn("px-4 pb-4 @2xl:block @2xl:p-0", open ? "block" : "hidden")}>
        <div className="mx-auto w-full max-w-[240px] @2xl:max-w-none">
          <h3 className="mb-2 hidden flex-wrap items-baseline justify-between gap-x-2 text-sm font-medium @2xl:flex">
            Preview
            <span className="text-xs font-normal text-muted-foreground">{what}</span>
          </h3>
          <VideoPreview preview={preview} controllerRef={controller} onPlayhead={onPlayhead} staleHint={staleHint} />
        </div>
      </div>
    </aside>
  );
}

/** Plays one line's voice clip at a time. */
function useLineClips(clips: Record<string, { url: string }>): LineClips {
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = useCallback(
    (lineId: string) => {
      const url = clips[lineId]?.url;
      const el = (audio.current ??= new Audio());
      el.onended = () => setPlaying(null);
      if (playing === lineId || !url) {
        el.pause();
        setPlaying(null);
        return;
      }
      el.src = url;
      el.currentTime = 0;
      el.play().then(
        () => setPlaying(lineId),
        () => {
          setPlaying(null);
          toast.error("Could not play the clip.");
        },
      );
    },
    [clips, playing],
  );
  return useMemo(() => ({ has: (id: string) => id in clips, playing, toggle }), [clips, playing, toggle]);
}

function VideoSettings({ styleInfo, draft, generalIssues, onChange }: { styleInfo: StyleInfo; draft: DraftSpec; generalIssues: number; onChange: (meta: Record<string, unknown>) => void }) {
  const meta = draft.meta ?? {};
  const fields = styleInfo.metaFields;
  return (
    <Collapsible className="@container rounded-xl border bg-card">
      <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left text-sm font-medium outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
        <BracesIcon className="size-4 shrink-0 text-muted-foreground" />
        Video settings
        <span className="truncate text-xs font-normal text-muted-foreground">title, theme and other fields of the whole video</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="flex flex-col gap-3 px-4 pb-4">
          {fields.length ? <FieldsForm fields={fields} value={meta} onChange={onChange} idPrefix="meta" /> : null}
          <JsonDisclosure hint="every setting, including size, frame rate, timing and voice" label="Video settings (JSON)" value={meta} rows={12} onChange={onChange} />
          {generalIssues ? <p className="text-xs text-muted-foreground">Issues outside scenes are listed in the issues panel above.</p> : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ValidationStatus({ checking, errors, warnings, failed }: { checking: boolean; errors: number; warnings: number; failed?: string }) {
  if (checking) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
        <Spinner className="size-3" />
        Checking
      </span>
    );
  }
  if (failed) return <span className="text-xs text-destructive">{failed}</span>;
  if (!errors && !warnings) {
    return (
      <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400" role="status">
        <CircleCheckIcon className="size-3.5" />
        Valid
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5" role="status">
      {errors ? <Badge variant="destructive">{errors} error{errors > 1 ? "s" : ""}</Badge> : null}
      {warnings ? (
        <Badge variant="outline" className="border-amber-500/30 text-amber-700 dark:text-amber-300">
          {warnings} warning{warnings > 1 ? "s" : ""}
        </Badge>
      ) : null}
    </span>
  );
}

function LengthMeter({ styleInfo, seconds }: { styleInfo: StyleInfo; seconds: number | null }) {
  const { min, max } = styleInfo.lengthSeconds;
  const target = styleInfo.targetSeconds;
  const scale = Math.max(max * 1.15, (seconds ?? 0) * 1.05);
  const pct = (x: number) => `${Math.min(100, Math.max(0, (x / scale) * 100))}%`;
  const state = seconds === null ? "unknown" : seconds < min || seconds > max ? "out" : seconds < target.min || seconds > target.max ? "near" : "good";
  return (
    <section className="rounded-xl border bg-card p-4" aria-label="Length">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">Length</h3>
        <span
          className={cn(
            "font-mono text-lg font-semibold tabular-nums",
            state === "out" && "text-destructive",
            state === "near" && "text-amber-600 dark:text-amber-400",
            state === "good" && "text-emerald-700 dark:text-emerald-400",
          )}
        >
          {seconds === null ? "–" : `${seconds.toFixed(1)} s`}
        </span>
      </div>
      <div className="relative mt-3 h-2 rounded-full bg-muted" aria-hidden>
        <div className="absolute inset-y-0 rounded-full bg-muted-foreground/15" style={{ left: pct(min), width: `calc(${pct(max)} - ${pct(min)})` }} />
        <div className="absolute inset-y-0 rounded-full bg-emerald-500/35" style={{ left: pct(target.min), width: `calc(${pct(target.max)} - ${pct(target.min)})` }} />
        {seconds !== null ? (
          <div className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-background" style={{ left: pct(seconds) }} />
        ) : null}
      </div>
      <p className="mt-2.5 text-xs text-muted-foreground">
        Target {target.min}–{target.max} s, allowed {min}–{max} s. Estimated at reading pace until voice clips exist.
      </p>
    </section>
  );
}

function IssuesPanel({ issues, draft, onPick }: { issues: Issue[]; draft: DraftSpec; onPick: (i: Issue) => void }) {
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: { issue: Issue; where: string | null }[] }[] = [];
    const byKey = new Map<string, (typeof out)[number]>();
    for (const issue of issues) {
      const idx = indexIssues([issue], draft);
      const sceneId = idx.byScene.keys().next().value as string | undefined;
      const si = sceneId ? draft.scenes.findIndex((s) => s.id === sceneId) : -1;
      const key = si >= 0 ? sceneId! : "general";
      const label = si >= 0 ? `Scene ${si + 1} · ${draft.scenes[si]!.type || "untyped"}` : "Script";
      let g = byKey.get(key);
      if (!g) {
        g = { key, label, items: [] };
        byKey.set(key, g);
        out.push(g);
      }
      const lineId = idx.byLine.keys().next().value as string | undefined;
      const li = si >= 0 && lineId ? draft.scenes[si]!.lines.findIndex((l) => l.id === lineId) : -1;
      g.items.push({ issue: { ...issue, sceneId: sceneId ?? issue.sceneId, lineId: lineId ?? issue.lineId }, where: li >= 0 ? `Line ${li + 1}` : null });
    }
    return out.sort((a, b) => (a.key === "general" ? -1 : b.key === "general" ? 1 : 0));
  }, [issues, draft]);

  return (
    <section className="flex max-h-72 flex-col rounded-xl border bg-card" aria-label="Issues">
      <h3 className="border-b px-4 py-2.5 text-sm font-medium">Issues</h3>
      {issues.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
          <CircleCheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
          No problems found.
        </p>
      ) : (
        <div className="overflow-y-auto px-2 py-2">
          {groups.map((g) => (
            <div key={g.key} className="mb-2 last:mb-0">
              <div className="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{g.label}</div>
              <ul>
                {g.items.map(({ issue, where }, n) => (
                  <li key={n}>
                    <button
                      type="button"
                      onClick={() => onPick(issue)}
                      className="flex w-full gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <IssueIcon severity={issue.severity} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        {where ? <span className="mr-1.5 font-medium">{where}</span> : null}
                        <span className="break-words">{issue.message}</span>
                        {pathLabel(issue.path) ? <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">{pathLabel(issue.path)}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function GuidePanel({ styleInfo, open, onOpenChange }: { styleInfo: StyleInfo; open: boolean; onOpenChange: (o: boolean) => void }) {
  if (!open) return null;
  return (
    <section className="rounded-xl border bg-card" aria-label="Writing guide">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <BookOpenIcon className="size-4 text-muted-foreground" />
          {styleInfo.name}: writing guide
        </h3>
        <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
          Hide
        </Button>
      </div>
      <div className="max-h-[480px] overflow-y-auto px-4 py-3">
        <Markdown source={styleInfo.guide} />
      </div>
    </section>
  );
}
