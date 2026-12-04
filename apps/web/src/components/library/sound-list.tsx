"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MusicIcon, PencilIcon, Trash2Icon, WandIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Confirm } from "@/components/settings/confirm";
import { removeLibraryItemAction, updateSoundAction } from "@/server/actions/library";
import type { LibrarySoundView } from "@/server/core/library";
import { PlayButton } from "./play-button";

export function formatLength(ms: number | null) {
  if (ms == null) return "–";
  const s = Math.round(ms / 100) / 10;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

export const parseTags = (s: string) => s.split(/[,\n]/).map((t) => t.trim()).filter(Boolean);

export function KindToggle({ value, onChange }: { value: "music" | "effect"; onChange: (v: "music" | "effect") => void }) {
  return (
    <div role="radiogroup" aria-label="Kind" className="inline-flex rounded-lg border p-0.5">
      {(["music", "effect"] as const).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", value === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {k === "music" ? <MusicIcon className="size-3.5" /> : <WandIcon className="size-3.5" />}
          {k === "music" ? "Music" : "Effect"}
        </button>
      ))}
    </div>
  );
}

/** Sounds as rows: play, name, kind, tags, tempo, length, licence; edit and remove when `editable`. */
export function SoundList({ sounds, editable }: { sounds: LibrarySoundView[]; editable: boolean }) {
  const [editing, setEditing] = useState<LibrarySoundView | null>(null);
  const router = useRouter();
  return (
    <>
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {sounds.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <PlayButton url={s.url} label={s.name} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="truncate text-sm font-medium" title={s.name}>
                    {s.name}
                  </span>
                  <Badge variant="outline" className="gap-1 font-normal">
                    {s.kind === "music" ? <MusicIcon /> : <WandIcon />}
                    {s.kind === "music" ? "Music" : "Effect"}
                  </Badge>
                  {s.status === "pending" ? <Badge variant="secondary">Uploading…</Badge> : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {s.tags.length ? (
                    s.tags.map((t) => (
                      <Badge key={t} variant="secondary" className="font-normal">
                        {t}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">No tags</span>
                  )}
                </div>
              </div>
            </div>
            <dl className="grid shrink-0 grid-cols-3 gap-x-4 pl-10 text-xs sm:w-72 sm:pl-0">
              <div>
                <dt className="text-muted-foreground">Length</dt>
                <dd className="tabular-nums">{formatLength(s.durationMs)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Tempo</dt>
                <dd className="tabular-nums">{s.tempoBpm ? `${s.tempoBpm} bpm` : "–"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">Licence</dt>
                <dd className="truncate" title={[s.license, s.source].filter(Boolean).join(" · ") || undefined}>
                  {s.license || <span className="text-muted-foreground">Own rights</span>}
                </dd>
              </div>
            </dl>
            {editable ? (
              <div className="flex shrink-0 gap-1 self-end sm:self-auto">
                <Button variant="ghost" size="icon-sm" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}>
                  <PencilIcon />
                </Button>
                <Confirm
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${s.name}`}>
                      <Trash2Icon />
                    </Button>
                  }
                  title={`Remove "${s.name}" from the Library?`}
                  description="Videos that already use it keep their own copy. It just stops being offered for new videos."
                  confirmLabel="Remove"
                  onConfirm={async () => {
                    const r = await removeLibraryItemAction(s.id);
                    if (!r.ok) {
                      toast.error(r.error);
                      return true;
                    }
                    toast.success(`Removed ${s.name}.`);
                    router.refresh();
                  }}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-md">{editing ? <EditSound key={editing.id} sound={editing} onDone={() => setEditing(null)} /> : null}</DialogContent>
      </Dialog>
    </>
  );
}

function EditSound({ sound, onDone }: { sound: LibrarySoundView; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(sound.name);
  const [kind, setKind] = useState(sound.kind);
  const [tags, setTags] = useState(sound.tags.join(", "));
  const [tempo, setTempo] = useState(sound.tempoBpm ? String(sound.tempoBpm) : "");
  const [license, setLicense] = useState(sound.license ?? "");
  const [source, setSource] = useState(sound.source ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const bpm = tempo.trim() ? Number(tempo) : null;
    if (bpm !== null && (!Number.isInteger(bpm) || bpm < 20 || bpm > 300)) {
      setError("Tempo is a whole number of beats per minute, 20 to 300.");
      return;
    }
    setBusy(true);
    const r = await updateSoundAction(sound.id, { name, kind, tags: parseTags(tags), tempoBpm: bpm, license: license || null, source: source || null });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast.success("Saved.");
    router.refresh();
    onDone();
  }
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Edit sound</DialogTitle>
        <DialogDescription>Tags help Claude pick it: mood, genre, instruments.</DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor="snd-name">Name</FieldLabel>
          <Input id="snd-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel>Kind</FieldLabel>
          <KindToggle value={kind} onChange={setKind} />
        </Field>
        <Field>
          <FieldLabel htmlFor="snd-tags">Tags</FieldLabel>
          <Input id="snd-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="chiptune, upbeat, loop" />
          <FieldDescription>Separate with commas.</FieldDescription>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="snd-tempo">Tempo (bpm)</FieldLabel>
            <Input id="snd-tempo" value={tempo} onChange={(e) => setTempo(e.target.value)} inputMode="numeric" placeholder="Optional" />
          </Field>
          <Field>
            <FieldLabel htmlFor="snd-license">Licence</FieldLabel>
            <Input id="snd-license" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="Optional" />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="snd-source">Source</FieldLabel>
          <Input id="snd-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Optional: where it came from" />
        </Field>
      </FieldGroup>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
