"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Kbd } from "@/components/ui/kbd";
import { createVideoAction } from "@/server/actions/board";
import { languageName, useNewVideoOptions } from "./new-video-options";

/**
 * New video: title, style, size, language and angle. It starts in Idea.
 * `styleId` preselects a style (the Styles page's "Make a video in this style").
 */
export function NewVideoDialog({
  styleId: presetStyleId,
  trigger,
  open: openProp,
  onOpenChange: onOpenChangeProp,
}: {
  styleId?: string;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { styles, languages, notice } = useNewVideoOptions();
  const id = useId();
  const router = useRouter();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = onOpenChangeProp ?? setOpenState;
  const initialStyle = styles.find((s) => s.id === presetStyleId) ?? styles[0] ?? null;
  const [title, setTitle] = useState("");
  const [angle, setAngle] = useState("");
  const [styleId, setStyleId] = useState<string | null>(initialStyle?.id ?? null);
  const [size, setSize] = useState<string | null>(initialStyle?.sizes[0]?.size ?? null);
  const [language, setLanguage] = useState<string>(languages[0] ?? "en");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const selected = styles.find((s) => s.id === styleId) ?? null;
  const sizes = selected?.sizes ?? [];
  const sizeRange = sizes.find((z) => z.size === size)?.lengthSeconds;

  function pickStyle(next: string | null) {
    setStyleId(next);
    const style = styles.find((s) => s.id === next);
    if (style && !style.sizes.some((z) => z.size === size)) setSize(style.sizes[0]?.size ?? null);
  }

  function reset() {
    setTitle("");
    setAngle("");
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!styleId || !size) {
      setError("Pick a style and a size.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await createVideoAction({ title, styleId, size: size as "9:16", language: language as "en", angle: angle || null });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`Created #${res.number}`, { description: title });
      setOpen(false);
      reset();
      router.push(`/videos/${res.id}`);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o && presetStyleId) pickStyle(presetStyleId);
        if (!o) setError(null);
      }}
    >
      {trigger !== undefined ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>New video</DialogTitle>
            <DialogDescription>It starts in Idea. Claude can pick it up from there for research.</DialogDescription>
          </DialogHeader>
          {notice ? <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{notice}</p> : null}
          {styles.length === 0 ? (
            notice ? null : (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                No styles are switched on in this workspace. An owner or admin can switch one on from its Styles page.
              </p>
            )
          ) : (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
                <Input
                  id={`${id}-title`}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Why octopuses have three hearts"
                  autoFocus
                  required
                  maxLength={200}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-style`}>Style</FieldLabel>
                <Select items={styles.map((s) => ({ value: s.id, label: s.name }))} value={styleId} onValueChange={(v) => pickStyle(v as string | null)}>
                  <SelectTrigger id={`${id}-style`} className="w-full">
                    <SelectValue placeholder="Pick a style" />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {styles.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                        {s.pilot ? <Badge variant="outline" className="ml-1">Draft · pilot</Badge> : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selected ? (
                  <FieldDescription>
                    {selected.pilot ? "A draft style: this video will be one of its pilots. " : ""}
                    {selected.description}
                  </FieldDescription>
                ) : null}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor={`${id}-size`}>Size</FieldLabel>
                  <Select items={sizes.map((z) => ({ value: z.size, label: z.label }))} value={size} onValueChange={(v) => setSize(v as string | null)}>
                    <SelectTrigger id={`${id}-size`} className="w-full">
                      <SelectValue placeholder="Pick a size" />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {sizes.map((z) => (
                        <SelectItem key={z.size} value={z.size}>
                          {z.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    {sizeRange ? `${sizeRange.min}–${sizeRange.max} s. ` : ""}
                    {selected && sizes.length === 1 ? `${selected.name} draws only this size.` : null}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-language`}>Language</FieldLabel>
                  <Select items={languages.map((l) => ({ value: l, label: languageName(l) }))} value={language} onValueChange={(v) => v && setLanguage(String(v))}>
                    <SelectTrigger id={`${id}-language`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {languages.map((l) => (
                        <SelectItem key={l} value={l}>
                          {languageName(l)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>Narration is English only for now.</FieldDescription>
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor={`${id}-angle`}>
                  Angle <span className="font-normal text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Textarea
                  id={`${id}-angle`}
                  value={angle}
                  onChange={(e) => setAngle(e.target.value)}
                  placeholder="The hook, the point of view, what makes it worth watching."
                  rows={3}
                  maxLength={2000}
                />
              </Field>
              {error ? <FieldError>{error}</FieldError> : null}
            </FieldGroup>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !title.trim() || !styleId || !size}>
              {pending ? "Creating…" : "Create video"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewVideoButton() {
  const [open, setOpen] = useState(false);
  // "N" opens the dialog when focus is not in a text field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.closest("[role=dialog],[role=menu],[role=listbox]"))) return;
      e.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <NewVideoDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm">
          <PlusIcon data-icon="inline-start" />
          <span className="hidden sm:inline">New video</span>
          <span className="sm:hidden">New</span>
          <Kbd className="ml-1 hidden bg-primary-foreground/15 text-primary-foreground lg:inline-flex">N</Kbd>
        </Button>
      }
    />
  );
}
