"use client";

import { useState } from "react";
import { BadgeCheckIcon, DownloadIcon, FilmIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { approveVideoAction, updateFinalAction } from "@/server/actions/video";
import { FreshBadge, IssueList, Section, TimeAgo } from "../bits";
import { StageCheck } from "../stage-check";
import type { Issue } from "../types";
import { stableUrl, useVideo } from "../video-context";

export function FinalTab() {
  const { data, videoId, run } = useVideo();
  const v = data.video;
  const [approving, setApproving] = useState(false);
  const [blocked, setBlocked] = useState<Issue[] | null>(null);
  const done = data.checklist.filter((c) => c.done).length;
  const poster = data.stills[0] ? stableUrl(data.stills[0].id, data.stills[0].url) : undefined;

  async function approve() {
    setApproving(true);
    setBlocked(null);
    const r = await run(() => approveVideoAction(videoId), { quiet: true, success: `#${v.number} approved.` });
    setApproving(false);
    if (!r.ok) setBlocked(r.issues?.length ? r.issues : [{ severity: "error", code: "approve", message: r.error }]);
  }

  return (
    <div className="flex flex-col gap-4">
      {v.approvedAt ? (
        <Alert className="border-emerald-500/30 bg-emerald-500/5">
          <BadgeCheckIcon className="text-emerald-600 dark:text-emerald-400" />
          <AlertTitle>Approved</AlertTitle>
          <AlertDescription>
            Approved <TimeAgo iso={v.approvedAt} />. The MP4 below is the approved file.
          </AlertDescription>
        </Alert>
      ) : (
        <StageCheck stage="final" hide={(code) => code.startsWith("final.") && code !== "final.render"} />
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Section title="Final video" actions={data.final ? <FreshBadge fresh={data.final.fresh} /> : null}>
          {data.final ? (
            <div className="flex flex-col gap-3">
              <video
                key={data.final.id}
                controls
                playsInline
                preload="metadata"
                poster={poster}
                src={stableUrl(data.final.id, data.final.url)}
                className="mx-auto aspect-[9/16] max-h-[560px] w-full rounded-lg bg-black object-contain"
                aria-label="Final render"
              />
              <Button variant="outline" nativeButton={false} render={<a href={data.final.downloadUrl} download />}>
                <DownloadIcon data-icon="inline-start" />
                Download MP4
              </Button>
            </div>
          ) : (
            <div className="flex h-56 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 text-center text-sm text-muted-foreground">
              <FilmIcon className="size-5" />
              No final render yet. Render it in the Video tab.
            </div>
          )}
        </Section>

        <div className="flex flex-col gap-4">
          <Section title="Review checklist" description={`${done} of ${data.checklist.length} ticked`}>
            <ul className="flex flex-col gap-1">
              {data.checklist.map((item) => (
                <ChecklistItem key={item.id} id={item.id} label={item.label} done={item.done} disabled={Boolean(v.approvedAt)} />
              ))}
            </ul>
          </Section>
          <CaptionEditor />
        </div>
      </div>

      {blocked ? (
        <Alert variant="destructive">
          <AlertTitle>Cannot approve yet</AlertTitle>
          <AlertDescription>
            <IssueList issues={blocked} className="mt-1 text-foreground" />
          </AlertDescription>
        </Alert>
      ) : null}

      {!v.approvedAt ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {v.stage === "final" ? "Approving marks the video as finished and keeps this render as the approved file." : "Move the card to Final to approve it."}
          </p>
          <Button onClick={approve} disabled={approving || v.stage !== "final"}>
            {approving ? <Spinner data-icon="inline-start" /> : <BadgeCheckIcon data-icon="inline-start" />}
            Approve video
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ChecklistItem({ id, label, done, disabled }: { id: string; label: string; done: boolean; disabled: boolean }) {
  const { videoId, run } = useVideo();
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const checked = optimistic ?? done;
  return (
    <li>
      <Label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 font-normal hover:bg-muted/50 has-disabled:cursor-default">
        <Checkbox
          checked={checked}
          disabled={disabled}
          onCheckedChange={async (c) => {
            setOptimistic(Boolean(c));
            await run(() => updateFinalAction(videoId, { items: { [id]: Boolean(c) } }));
            setOptimistic(null);
          }}
        />
        <span className={checked ? "text-muted-foreground line-through decoration-muted-foreground/40" : ""}>{label}</span>
      </Label>
    </li>
  );
}

function CaptionEditor() {
  const { data, videoId, run } = useVideo();
  const serverKey = JSON.stringify([data.video.caption ?? "", data.video.hashtags ?? ""]);
  const [base, setBase] = useState(serverKey);
  const [caption, setCaption] = useState(data.video.caption ?? "");
  const [hashtags, setHashtags] = useState(data.video.hashtags ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = caption !== (data.video.caption ?? "") || hashtags !== (data.video.hashtags ?? "");

  if (base !== serverKey) {
    setBase(serverKey);
    const wasDirty = caption !== JSON.parse(base)[0] || hashtags !== JSON.parse(base)[1];
    if (!wasDirty) {
      setCaption(data.video.caption ?? "");
      setHashtags(data.video.hashtags ?? "");
    }
  }

  const tags = hashtags
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <Section
      title="Caption and hashtags"
      description="What goes with the post."
      actions={
        <Button
          size="sm"
          disabled={!dirty || saving}
          onClick={async () => {
            setSaving(true);
            await run(() => updateFinalAction(videoId, { caption: caption.trim() || null, hashtags: hashtags.trim() || null }), { success: "Caption saved." });
            setSaving(false);
          }}
        >
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="caption">Caption</FieldLabel>
          <Textarea id="caption" value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} placeholder="One or two lines that make people watch." />
          <FieldDescription className="tabular-nums">{caption.length} characters</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="hashtags">Hashtags</FieldLabel>
          <Input id="hashtags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} placeholder="#news #space #pakistan" />
          <FieldDescription>
            {tags.length} tag{tags.length === 1 ? "" : "s"}
            {tags.some((t) => !t.startsWith("#")) ? ". Tags usually start with #." : ""}
          </FieldDescription>
        </Field>
      </div>
    </Section>
  );
}
