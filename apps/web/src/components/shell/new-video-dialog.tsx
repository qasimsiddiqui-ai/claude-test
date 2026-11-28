"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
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
import type { ShellFormat } from "./types";

export function NewVideoDialog({
  formats,
  trigger,
  open: openProp,
  onOpenChange: onOpenChangeProp,
}: {
  formats: ShellFormat[];
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const router = useRouter();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = onOpenChangeProp ?? setOpenState;
  const [title, setTitle] = useState("");
  const [angle, setAngle] = useState("");
  const [formatId, setFormatId] = useState<string | null>(formats[0]?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const selected = formats.find((f) => f.id === formatId);

  function reset() {
    setTitle("");
    setAngle("");
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!formatId) {
      setError("Pick a format.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await createVideoAction({ title, formatId, angle: angle || null });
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
        if (!o) setError(null);
      }}
    >
      {trigger !== undefined ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>New video</DialogTitle>
            <DialogDescription>Starts as a card in Idea. Claude can pick it up from there for research.</DialogDescription>
          </DialogHeader>
          {formats.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No formats are switched on in this workspace. Ask an admin to enable one in Settings.
            </p>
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
                <FieldLabel htmlFor={`${id}-format`}>Format</FieldLabel>
                <Select
                  items={formats.map((f) => ({ value: f.id, label: f.name }))}
                  value={formatId}
                  onValueChange={(v) => setFormatId(v as string | null)}
                >
                  <SelectTrigger id={`${id}-format`} className="w-full">
                    <SelectValue placeholder="Pick a format" />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {formats.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selected?.description ? <FieldDescription>{selected.description}</FieldDescription> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-angle`}>
                  Angle <span className="font-normal text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Textarea
                  id={`${id}-angle`}
                  value={angle}
                  onChange={(e) => setAngle(e.target.value)}
                  placeholder="The hook, the point of view, what makes it worth 45 seconds."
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
            <Button type="submit" disabled={pending || !title.trim() || formats.length === 0}>
              {pending ? "Creating…" : "Create video"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewVideoButton({ formats }: { formats: ShellFormat[] }) {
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
      formats={formats}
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
