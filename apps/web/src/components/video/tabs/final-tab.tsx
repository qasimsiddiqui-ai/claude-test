"use client";

import { useState } from "react";
import { BadgeCheckIcon, DownloadIcon, FilmIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { updateFinalAction } from "@/server/actions/video";
import { FreshBadge, Section, TimeAgo } from "../bits";
import { StageCheck } from "../stage-check";
import { stableUrl, useVideo } from "../video-context";
import { aspectClass } from "./preview-render-tabs";

/** Final: reached by itself when the final render passes its file checks. Download, caption, hashtags. */
export function FinalTab() {
  const { data } = useVideo();
  const v = data.video;
  const poster = data.stills[0] ? stableUrl(data.stills[0].id, data.stills[0].url) : undefined;

  return (
    <div className="flex flex-col gap-4">
      {v.finishedAt ? (
        <Alert className="border-emerald-500/30 bg-emerald-500/5">
          <BadgeCheckIcon className="text-emerald-600 dark:text-emerald-400" />
          <AlertTitle>Finished</AlertTitle>
          <AlertDescription>
            Reached Final <TimeAgo iso={v.finishedAt} />: the final render passed its file checks.
          </AlertDescription>
        </Alert>
      ) : (
        <StageCheck stage="final" />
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
                className={`mx-auto max-h-[560px] w-full rounded-lg bg-black object-contain ${aspectClass(v.size)}`}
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
              No final render yet. It is made at the Render step, after the Preview stop is approved. Download, caption and hashtags are ready here when it passes its checks.
            </div>
          )}
        </Section>

        <div className="flex flex-col gap-4">
          <CaptionEditor />
        </div>
      </div>
    </div>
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
      description="What goes with the post. Posting itself happens outside the studio."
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
          <Input id="hashtags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} placeholder="#gold #economy #explained" />
          <FieldDescription>
            {tags.length} tag{tags.length === 1 ? "" : "s"}
            {tags.some((t) => !t.startsWith("#")) ? ". Tags usually start with #." : ""}
          </FieldDescription>
        </Field>
      </div>
    </Section>
  );
}
