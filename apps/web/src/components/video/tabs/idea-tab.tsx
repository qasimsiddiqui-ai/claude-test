"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { updateIdeaAction } from "@/server/actions/video";
import { languageName, useNewVideoOptions } from "@/components/shell/new-video-options";
import { Section } from "../bits";
import { AssigneePicker } from "../header";
import { StageCheck } from "../stage-check";
import { useVideo } from "../video-context";

export function IdeaTab() {
  const { data, videoId, run, archived } = useVideo();
  const { styles, languages } = useNewVideoOptions();
  const router = useRouter();
  const v = data.video;
  const [base, setBase] = useState({ title: v.title, angle: v.angle ?? "" });
  const [title, setTitle] = useState(v.title);
  const [angle, setAngle] = useState(v.angle ?? "");
  const [saving, setSaving] = useState(false);

  // Pick up changes made elsewhere (another tab, Claude) while nothing is edited here.
  if (base.title !== v.title || base.angle !== (v.angle ?? "")) {
    const dirtyNow = title !== base.title || angle !== base.angle;
    setBase({ title: v.title, angle: v.angle ?? "" });
    if (!dirtyNow) {
      setTitle(v.title);
      setAngle(v.angle ?? "");
    }
  }

  const dirty = title.trim() !== v.title || angle.trim() !== (v.angle ?? "").trim();
  const locked = Boolean(v.spec);
  // Styles this person may start a video in, plus the video's own (it may be switched off since, or a draft).
  const styleItems = [
    ...(styles.some((f) => f.id === v.styleId) ? [] : [{ value: v.styleId, label: data.style?.name ?? v.styleId }]),
    ...styles.map((f) => ({ value: f.id, label: f.pilot ? `${f.name} (draft · pilot)` : f.name })),
  ];
  const sizes = data.style?.sizes ?? [];
  const sizeItems = [
    ...(sizes.some((z) => z.size === v.size) ? [] : [{ value: v.size, label: v.size }]),
    ...sizes.map((z) => ({ value: z.size, label: z.label })),
  ];
  const range = sizes.find((z) => z.size === v.size)?.lengthSeconds;

  async function save() {
    setSaving(true);
    await run(() => updateIdeaAction(videoId, { title: title.trim(), angle: angle.trim() || null }), { success: "Idea saved." });
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="idea" />
      <Section
        title="Idea"
        description="What the video is about and the angle it takes. Claude reads this before researching."
        actions={
          <Button size="sm" onClick={save} disabled={!dirty || saving || !title.trim()}>
            {saving ? <Spinner data-icon="inline-start" /> : null}
            Save
          </Button>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty) void save();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="idea-title">Title</FieldLabel>
              <Input id="idea-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-invalid={!title.trim()} />
            </Field>
            <Field>
              <FieldLabel htmlFor="idea-angle">Angle</FieldLabel>
              <Textarea
                id="idea-angle"
                value={angle}
                onChange={(e) => setAngle(e.target.value)}
                rows={4}
                placeholder="Why this story, for whom, and the one thing a viewer should take away."
              />
              <FieldDescription>Optional. One or two sentences is enough.</FieldDescription>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Style</FieldLabel>
                <Select
                  items={styleItems}
                  value={v.styleId}
                  disabled={locked || archived}
                  onValueChange={async (val) => {
                    if (!val || val === v.styleId) return;
                    const next = styles.find((s) => s.id === val);
                    const keepSize = next?.sizes.some((z) => z.size === v.size);
                    const patch = { styleId: String(val), ...(keepSize || !next?.sizes[0] ? {} : { size: next.sizes[0].size as "9:16" }) };
                    const r = await run(() => updateIdeaAction(videoId, patch), { success: `Style changed to ${next?.name ?? val}.` });
                    if (r.ok) router.refresh();
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Style">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {styleItems.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {locked ? (
                    <Locked>Fixed once a script exists. Make a new video to use another style.</Locked>
                  ) : (
                    <>
                      {v.pilot ? "A pilot of this draft style. " : ""}
                      <Link href={`/styles/${v.styleId}`} className="underline underline-offset-2">
                        Read the style
                      </Link>
                    </>
                  )}
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Size</FieldLabel>
                <Select
                  items={sizeItems}
                  value={v.size}
                  disabled={locked || archived}
                  onValueChange={async (val) => {
                    if (!val || val === v.size) return;
                    const r = await run(() => updateIdeaAction(videoId, { size: String(val) as "9:16" }), { success: `Size changed to ${val}.` });
                    if (r.ok) router.refresh();
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Size">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sizeItems.map((z) => (
                      <SelectItem key={z.value} value={z.value}>
                        {z.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {locked ? (
                    <Locked>Fixed once a script exists: the script is laid out for its size.</Locked>
                  ) : range ? (
                    `${range.min}–${range.max} s in this style.`
                  ) : null}
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Language</FieldLabel>
                <Select
                  items={languages.map((l) => ({ value: l, label: languageName(l) }))}
                  value={v.language}
                  disabled={archived}
                  onValueChange={async (val) => {
                    if (!val || val === v.language) return;
                    await run(() => updateIdeaAction(videoId, { language: String(val) as "en" }), { success: "Language changed." });
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {languages.map((l) => (
                      <SelectItem key={l} value={l}>
                        {languageName(l)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>Narration is English only for now.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Assignee</FieldLabel>
                <AssigneePicker className="w-full" />
                <FieldDescription>Who moves this video along.</FieldDescription>
              </Field>
            </div>
          </FieldGroup>
        </form>
      </Section>
    </div>
  );
}

function Locked({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <LockIcon className="size-3" />
      {children}
    </span>
  );
}
