"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { STEP_LABELS, type Step } from "@studio/contracts";
import { BotIcon, MessageSquareIcon, PanelRightCloseIcon, TagIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { addCommentAction } from "@/server/actions/video";
import { initials, TimeAgo } from "./bits";
import type { Detail } from "./types";
import { useVideo } from "./video-context";

// ---------------------------------------------------------------------------
// The Discussion panel: comments and the activity log, docked on the right on
// wide screens (collapsible, remembered per browser) and a sheet on narrow ones.

/** Wide enough to dock the panel next to the main column. Matches Tailwind's `xl`. */
const WIDE = "(min-width: 80rem)";
const STORAGE_KEY = "video.discussion.docked";

const dockedListeners = new Set<() => void>();

function subscribeDocked(cb: () => void) {
  dockedListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    dockedListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function readDocked() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "closed";
  } catch {
    return true;
  }
}

function writeDocked(open: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, open ? "open" : "closed");
  } catch {
    // Not remembered (private mode); the toggle still works for this page.
  }
  dockedListeners.forEach((l) => l());
}

function subscribeWide(cb: () => void) {
  const mql = window.matchMedia(WIDE);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
}

type Section = "comments" | "activity";

type DiscussionCtx = {
  /** The docked panel is shown (wide screens). */
  docked: boolean;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  section: Section;
  setSection: (s: Section) => void;
  wide: boolean;
  toggle: () => void;
  hide: () => void;
};

const DiscussionContext = createContext<DiscussionCtx | null>(null);

function useDiscussion() {
  const ctx = useContext(DiscussionContext);
  if (!ctx) throw new Error("useDiscussion outside DiscussionProvider");
  return ctx;
}

export function DiscussionProvider({ children }: { children: React.ReactNode }) {
  const docked = useSyncExternalStore(subscribeDocked, readDocked, () => true);
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [section, setSection] = useState<Section>("comments");

  const toggle = useCallback(() => {
    if (window.matchMedia(WIDE).matches) {
      writeDocked(!readDocked());
      setSection("comments");
    } else {
      setSection("comments");
      setSheetOpen((o) => !o);
    }
  }, []);
  const hide = useCallback(() => writeDocked(false), []);

  return (
    <DiscussionContext.Provider value={{ docked, sheetOpen, setSheetOpen, section, setSection, wide, toggle, hide }}>{children}</DiscussionContext.Provider>
  );
}

/** Header button that shows the comment count and opens or hides the Discussion panel. */
export function DiscussionToggle({ className }: { className?: string }) {
  const { data } = useVideo();
  const { docked, sheetOpen, wide, toggle } = useDiscussion();
  const open = wide ? docked : sheetOpen;
  const count = data.comments.length;
  return (
    <Button
      variant={open ? "secondary" : "outline"}
      onClick={toggle}
      aria-expanded={open}
      aria-controls="video-discussion"
      className={className}
      aria-label={`Comments: ${count}. ${open ? "Hide" : "Show"} the discussion panel.`}
    >
      <MessageSquareIcon data-icon="inline-start" />
      <span className="hidden sm:inline">Comments</span>
      <span className={cn("rounded-full px-1.5 text-xs tabular-nums", count ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{count}</span>
    </Button>
  );
}

/** The docked panel on wide screens and the sheet on narrow ones. Place it as the last child of a flex row. */
export function DiscussionPanel() {
  const { docked, sheetOpen, setSheetOpen, wide } = useDiscussion();
  return (
    <>
      {docked ? (
        <aside
          id={wide ? "video-discussion" : undefined}
          aria-label="Discussion"
          className="sticky top-(--header-height) hidden h-[calc(100svh-var(--header-height)-0.5rem)] w-[340px] shrink-0 flex-col border-l xl:flex 2xl:w-[380px]"
        >
          <DiscussionBody docked />
        </aside>
      ) : null}
      <Sheet open={sheetOpen && !wide} onOpenChange={setSheetOpen}>
        <SheetContent side="right" id={wide ? undefined : "video-discussion"} className="gap-0 p-0 data-[side=right]:w-[92%] data-[side=right]:sm:max-w-md">
          <SheetTitle className="sr-only">Discussion</SheetTitle>
          <SheetDescription className="sr-only">Comments and activity for this video.</SheetDescription>
          <DiscussionBody />
        </SheetContent>
      </Sheet>
    </>
  );
}

function DiscussionBody({ docked = false }: { docked?: boolean }) {
  const { data } = useVideo();
  const { section, setSection, hide } = useDiscussion();
  return (
    <Tabs value={section} onValueChange={(v) => setSection(v as Section)} className="min-h-0 flex-1 gap-0">
      <div className={cn("flex h-12 shrink-0 items-center gap-2 border-b px-3", !docked && "pr-12")}>
        <TabsList aria-label="Discussion">
          <TabsTrigger value="comments" className="px-2.5">
            Comments
            <span className="text-xs text-muted-foreground tabular-nums">{data.comments.length}</span>
          </TabsTrigger>
          <TabsTrigger value="activity" className="px-2.5">
            Activity
          </TabsTrigger>
        </TabsList>
        {docked ? (
          <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={hide} aria-label="Hide the discussion panel" title="Hide">
            <PanelRightCloseIcon />
          </Button>
        ) : null}
      </div>
      <TabsContent value="comments" className="flex min-h-0 flex-col">
        <Comments />
      </TabsContent>
      <TabsContent value="activity" className="min-h-0 overflow-y-auto p-4">
        <Activity />
      </TabsContent>
    </Tabs>
  );
}

function Comments() {
  const { data, videoId, run, tab, setTab } = useVideo();
  const [body, setBody] = useState("");
  const [tagged, setTagged] = useState(true);
  const [saving, setSaving] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const count = data.comments.length;

  // Newest at the bottom, next to the composer: keep it in view as comments arrive.
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  async function submit() {
    if (!body.trim()) return;
    setSaving(true);
    const r = await run(() => addCommentAction(videoId, body, tagged ? tab : null));
    setSaving(false);
    if (r.ok) setBody("");
  }

  return (
    <>
      {count === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
          <MessageSquareIcon className="size-5 text-muted-foreground" />
          <p className="text-sm font-medium">No comments yet</p>
          <p className="text-xs text-muted-foreground">Leave a note for the team or for Claude: it reads them when it works on this video.</p>
        </div>
      ) : (
        <ol ref={list} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4" aria-label="Comments, oldest first">
          {data.comments.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              <Avatar className="mt-0.5 size-6">
                {c.authorImage ? <AvatarImage src={c.authorImage} alt="" /> : null}
                <AvatarFallback className="text-[10px]">{initials(c.authorName)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                  <span className="font-medium">{c.authorName ?? "Someone"}</span>
                  {c.viaClaude ? (
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      <BotIcon data-icon="inline-start" />
                      via Claude
                    </Badge>
                  ) : null}
                  <TimeAgo iso={c.createdAt} className="text-muted-foreground" />
                  {c.step ? (
                    <button
                      type="button"
                      onClick={() => setTab(c.step!)}
                      className="ml-auto rounded-sm border px-1.5 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      title={`About ${STEP_LABELS[c.step]}: open the tab`}
                    >
                      {STEP_LABELS[c.step]}
                    </button>
                  ) : null}
                </div>
                <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">{c.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <form
        className="flex shrink-0 flex-col gap-2 border-t bg-muted/20 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a comment for the team or for Claude"
          aria-label="New comment"
          rows={3}
          className="min-h-20 resize-y bg-background"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <div className="flex items-center gap-2">
          <StageTag stage={tab} on={tagged} onChange={setTagged} />
          <span className="hidden text-[11px] text-muted-foreground 2xl:inline">
            <Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd>
          </span>
          <Button type="submit" size="sm" disabled={saving || !body.trim()} className="ml-auto">
            {saving ? <Spinner data-icon="inline-start" /> : null}
            Comment
          </Button>
        </div>
      </form>
    </>
  );
}

/** Whether the new comment is tagged with the stage being viewed. */
function StageTag({ stage, on, onChange }: { stage: Step; on: boolean; onChange: (on: boolean) => void }) {
  return on ? (
    <span className="inline-flex h-6 items-center gap-1 rounded-md border bg-background pl-1.5 text-xs text-muted-foreground">
      <TagIcon className="size-3" aria-hidden />
      {STEP_LABELS[stage]}
      <button type="button" onClick={() => onChange(false)} className="flex size-5 items-center justify-center rounded-sm hover:bg-muted hover:text-foreground" aria-label={`Do not tag the comment with ${STEP_LABELS[stage]}`}>
        <XIcon className="size-3" />
      </button>
    </span>
  ) : (
    <button type="button" onClick={() => onChange(true)} className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
      <TagIcon className="size-3" aria-hidden />
      Tag {STEP_LABELS[stage]}
    </button>
  );
}

type Ev = Detail["events"][number];

const JOB_NAMES: Record<string, string> = { tts: "voice generation", stills: "stills", render: "render" };

function stage(s: unknown) {
  return STEP_LABELS[s as Step] ?? String(s);
}

/** One short sentence per activity event. */
export function describeEvent(e: Ev): string {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const job = JOB_NAMES[String(d.type)] ?? "a job";
  switch (e.type) {
    case "video.created":
      return "created the video";
    case "video.updated": {
      const fields = Array.isArray(d.fields) ? (d.fields as string[]) : [];
      const names = fields.map((f) => (f === "assigneeId" ? "assignee" : f === "styleId" || f === "styleVersion" ? "style" : f));
      const uniq = [...new Set(names)];
      return uniq.length ? `changed the ${uniq.join(", ")}` : "updated the idea";
    }
    case "video.moved":
      return `moved it from ${stage(d.from)} to ${stage(d.to)}`;
    case "video.move_blocked":
      if (d.waitingForApproval) return `tried to move it to ${stage(d.to)}; it waits at the ${stage(d.at)} stop`;
      return `tried to move it to ${stage(d.to)}; ${stage(d.at)} has ${d.issues ?? "open"} issue${d.issues === 1 ? "" : "s"}`;
    case "approval.requested":
      return `asked for approval at ${stage(d.step)}${d.note ? `: “${String(d.note).slice(0, 120)}”` : ""}`;
    case "approval.given":
      return `approved ${stage(d.step)}${d.note ? `: “${String(d.note).slice(0, 120)}”` : ""}`;
    case "approval.changes_requested":
      return `sent it back at ${stage(d.step)}: “${String(d.note ?? "").slice(0, 160)}”`;
    case "step_note.saved":
      return `saved a ${stage(d.step)} step note`;
    case "sound.recommended":
      return "recommended the voice, music and effects";
    case "final.updated":
      return "edited the caption and hashtags";
    case "video.archived":
      return "archived the video";
    case "research.saved":
      return `saved the research (${d.sources ?? 0} source${d.sources === 1 ? "" : "s"}${d.ready ? ", ready" : ""})`;
    case "script.saved":
      return Number(d.errors) > 0 ? `saved a draft script with ${d.errors} error${d.errors === 1 ? "" : "s"}` : "saved the script";
    case "voice.changed": {
      const v = d.voice as { provider?: string; voiceId?: string } | null;
      if (!v) return "set the voice to the style's default";
      if (v.provider === "none") return "chose no narration";
      return `set the voice to ${v.provider}/${v.voiceId}`;
    }
    case "comment.added":
      return d.step ? `commented on ${stage(d.step)}` : "commented";
    case "image.added":
    case "image.uploaded":
      return `added image ${d.filename ? `“${String(d.filename)}”` : ""}`.trim();
    case "image.updated":
      return "edited an image's credits";
    case "job.queued":
      return `queued ${job}`;
    case "job.started":
      return `started ${job}${d.worker ? ` on ${d.worker}` : ""}`;
    case "job.done":
      return `finished ${job}`;
    case "job.failed":
      return `${job === "a job" ? "a job" : job} failed${d.error ? `: ${String(d.error).slice(0, 120)}` : ""}`;
    case "job.retrying":
      return `${job} failed and will retry`;
    case "job.cancelled":
      return "cancelled a job";
    case "job.lease_expired":
      return `${job} lost contact with the worker and went back to the queue`;
    default:
      return e.type.replace(/[._]/g, " ");
  }
}

function actorOf(e: Ev) {
  if (e.actorKind === "system") return "System";
  if (e.actorKind === "worker") return "Worker";
  return e.actorName ?? "Someone";
}

function Activity() {
  const { data } = useVideo();
  if (data.events.length === 0) return <p className="text-xs text-muted-foreground">Nothing has happened yet.</p>;
  return (
    <ol className="relative flex flex-col gap-3 border-l pl-4" aria-label="Activity, newest first">
      {data.events.map((e) => (
        <li key={e.id} className="relative text-xs leading-relaxed">
          <span
            className={cn(
              "absolute top-1.5 -left-[19.5px] size-1.5 rounded-full ring-4 ring-background",
              e.type === "job.failed" ? "bg-destructive" : e.actorKind === "claude" ? "bg-violet-500" : "bg-muted-foreground/50",
            )}
            aria-hidden
          />
          <span className="font-medium text-foreground">{actorOf(e)}</span>
          {e.actorKind === "claude" ? <span className="text-violet-600 dark:text-violet-400"> via Claude</span> : null}{" "}
          <span className="text-muted-foreground">{describeEvent(e)}</span>
          <div>
            <TimeAgo iso={e.createdAt} className="text-[11px] text-muted-foreground/80" />
          </div>
        </li>
      ))}
    </ol>
  );
}
