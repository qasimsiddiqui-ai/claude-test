"use client";

import { useState } from "react";
import { STAGE_LABELS, type Stage } from "@studio/contracts";
import { BotIcon, MessageSquareIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { addCommentAction } from "@/server/actions/video";
import { initials, TimeAgo } from "./bits";
import type { Detail } from "./types";
import { useVideo } from "./video-context";

export function VideoSidebar() {
  return (
    <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-4">
      <Comments />
      <Activity />
    </aside>
  );
}

function Comments() {
  const { data, videoId, run } = useVideo();
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!body.trim()) return;
    setSaving(true);
    const r = await run(() => addCommentAction(videoId, body));
    setSaving(false);
    if (r.ok) setBody("");
  }

  return (
    <section aria-labelledby="comments-h" className="flex flex-col gap-3">
      <h2 id="comments-h" className="flex items-center gap-2 text-sm font-medium">
        <MessageSquareIcon className="size-4 text-muted-foreground" />
        Comments
        {data.comments.length ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{data.comments.length}</span> : null}
      </h2>
      {data.comments.length === 0 ? (
        <p className="text-xs text-muted-foreground">No comments yet. Leave a note for the team or for Claude: it reads them when it works on this video.</p>
      ) : (
        <ol className="flex max-h-[420px] flex-col gap-3 overflow-y-auto pr-1">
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
                </div>
                <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">{c.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Add a comment"
          aria-label="New comment"
          rows={2}
          className="min-h-16 resize-y"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="hidden text-[11px] text-muted-foreground sm:inline">
            <Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd> to send
          </span>
          <Button type="submit" size="sm" disabled={saving || !body.trim()} className="ml-auto">
            {saving ? <Spinner data-icon="inline-start" /> : null}
            Comment
          </Button>
        </div>
      </form>
    </section>
  );
}

type Ev = Detail["events"][number];

const JOB_NAMES: Record<string, string> = { tts: "voice generation", stills: "stills", render: "render" };

function stage(s: unknown) {
  return STAGE_LABELS[s as Stage] ?? String(s);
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
      const names = fields.map((f) => (f === "assigneeId" ? "assignee" : f === "formatId" || f === "formatVersion" ? "format" : f));
      const uniq = [...new Set(names)];
      return uniq.length ? `changed the ${uniq.join(", ")}` : "updated the idea";
    }
    case "video.moved":
      return `moved it from ${stage(d.from)} to ${stage(d.to)}`;
    case "video.move_blocked":
      return `tried to move it to ${stage(d.to)}; ${stage(d.at)} has ${d.issues ?? "open"} issue${d.issues === 1 ? "" : "s"}`;
    case "video.approved":
      return "approved the video";
    case "video.archived":
      return "archived the video";
    case "research.saved":
      return `saved the research (${d.sources ?? 0} source${d.sources === 1 ? "" : "s"}${d.ready ? ", ready" : ""})`;
    case "script.saved":
      return Number(d.errors) > 0 ? `saved a draft script with ${d.errors} error${d.errors === 1 ? "" : "s"}` : "saved the script";
    case "voice.changed": {
      const v = d.voice as { provider?: string; voiceId?: string } | null;
      if (!v) return "set the voice to the workspace default";
      if (v.provider === "none") return "made the video silent";
      return `set the voice to ${v.provider}/${v.voiceId}`;
    }
    case "comment.added":
      return "commented";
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
      return `${job} lost contact with the PC and went back to the queue`;
    case "audio.reviewed":
      return "marked the audio as reviewed";
    case "video.reviewed":
      return "marked the final render as reviewed";
    default:
      return e.type.replace(/[._]/g, " ");
  }
}

function actorOf(e: Ev) {
  if (e.actorKind === "system") return "System";
  if (e.actorKind === "worker") return "PC worker";
  return e.actorName ?? "Someone";
}

function Activity() {
  const { data } = useVideo();
  return (
    <section aria-labelledby="activity-h" className="flex flex-col gap-3">
      <h2 id="activity-h" className="text-sm font-medium">
        Activity
      </h2>
      {data.events.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nothing has happened yet.</p>
      ) : (
        <ol className="relative flex flex-col gap-3 border-l pl-4">
          {data.events.map((e) => (
            <li key={e.id} className="relative text-xs leading-relaxed">
              <span
                className={
                  "absolute top-1.5 -left-[19.5px] size-1.5 rounded-full ring-4 ring-background " +
                  (e.type === "job.failed" ? "bg-destructive" : e.actorKind === "claude" ? "bg-violet-500" : "bg-muted-foreground/50")
                }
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
      )}
    </section>
  );
}
