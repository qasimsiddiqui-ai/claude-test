"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { updateIdeaAction } from "@/server/actions/video";
import { Section } from "../bits";
import { AssigneePicker } from "../header";
import { StageCheck } from "../stage-check";
import { useVideo } from "../video-context";

export function IdeaTab() {
  const { data, videoId, run, formats, format } = useVideo();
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
  const formatItems = formats.some((f) => f.id === v.formatId)
    ? formats.map((f) => ({ value: f.id, label: f.name }))
    : [{ value: v.formatId, label: format?.name ?? v.formatId }, ...formats.map((f) => ({ value: f.id, label: f.name }))];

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
                <FieldLabel>Format</FieldLabel>
                <Select
                  items={formatItems}
                  value={v.formatId}
                  disabled={locked}
                  onValueChange={async (val) => {
                    if (!val || val === v.formatId) return;
                    const r = await run(() => updateIdeaAction(videoId, { formatId: String(val) }), { success: "Format changed." });
                    if (r.ok) router.refresh();
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {formatItems.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {locked ? (
                    <span className="inline-flex items-center gap-1">
                      <LockIcon className="size-3" />
                      Fixed once a script exists. Create a new video to use another format.
                    </span>
                  ) : (
                    (format?.description ?? "Pick the kind of video.")
                  )}
                </FieldDescription>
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
