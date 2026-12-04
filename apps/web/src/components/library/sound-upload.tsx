"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, CircleAlertIcon, FileAudioIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { soundUploadsDoneAction, startSoundUploadsAction } from "@/server/actions/library";
import { KindToggle, parseTags } from "./sound-list";

const ACCEPT = ".wav,.mp3,.ogg,.oga,.opus,audio/wav,audio/x-wav,audio/mpeg,audio/ogg";
const MAX_BYTES = 25 * 1024 * 1024;

type Row = { file: File; state: "waiting" | "uploading" | "done" | "failed"; error?: string };

/** "Upload sounds": choose several files, give them a kind and tags, upload each to a signed link. */
export function SoundUpload() {
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  return (
    <>
      <Button onClick={() => input.current?.click()}>
        <UploadIcon data-icon="inline-start" />
        Upload sounds
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="sound-file-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (!files.length) return;
          const tooBig = files.filter((f) => f.size > MAX_BYTES);
          if (tooBig.length) toast.error(`${tooBig.map((f) => f.name).join(", ")}: sounds may be at most 25 MB.`);
          const ok = files.filter((f) => f.size <= MAX_BYTES).slice(0, 20);
          if (ok.length) setRows(ok.map((file) => ({ file, state: "waiting" })));
        }}
      />
      <Dialog open={rows !== null} onOpenChange={(o) => !o && setRows(null)}>
        <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-lg">{rows ? <UploadForm rows={rows} setRows={setRows} onDone={() => setRows(null)} /> : null}</DialogContent>
      </Dialog>
    </>
  );
}

function UploadForm({ rows, setRows, onDone }: { rows: Row[]; setRows: (r: Row[]) => void; onDone: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<"music" | "effect">(rows.every((r) => r.file.size < 400_000) ? "effect" : "music");
  const [tags, setTags] = useState("");
  const [tempo, setTempo] = useState("");
  const [license, setLicense] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finished = rows.every((r) => r.state === "done" || r.state === "failed") && rows.some((r) => r.state !== "waiting");

  async function upload() {
    const bpm = tempo.trim() ? Number(tempo) : null;
    if (bpm !== null && (!Number.isInteger(bpm) || bpm < 20 || bpm > 300)) return setError("Tempo is a whole number of beats per minute, 20 to 300.");
    setBusy(true);
    setError(null);
    const started = await startSoundUploadsAction(
      rows.map((r) => ({ filename: r.file.name, contentType: r.file.type, sizeBytes: r.file.size, kind, tags: parseTags(tags), tempoBpm: kind === "music" ? bpm : null, license: license || null })),
    );
    if (!started.ok) {
      setBusy(false);
      return setError(started.error);
    }
    let next = rows.map((r) => ({ ...r }));
    for (const [i, u] of started.uploads.entries()) {
      next = next.map((r, j) => (j === i ? { ...r, state: "uploading" } : r));
      setRows(next);
      try {
        const res = await fetch(u.uploadUrl, { method: "PUT", body: rows[i]!.file, headers: { "content-type": u.contentType } });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string; issues?: { message: string }[] } | null;
          throw new Error(body?.issues?.map((x) => x.message).join(" ") || body?.error || `HTTP ${res.status}`);
        }
        next = next.map((r, j) => (j === i ? { ...r, state: "done" } : r));
      } catch (e) {
        next = next.map((r, j) => (j === i ? { ...r, state: "failed", error: (e as Error).message } : r));
      }
      setRows(next);
    }
    await soundUploadsDoneAction();
    setBusy(false);
    router.refresh();
    const done = next.filter((r) => r.state === "done").length;
    if (done === next.length) {
      toast.success(`${done} sound${done > 1 ? "s" : ""} added to the Library.`);
      onDone();
    } else toast.error(`${next.length - done} of ${next.length} could not be added.`);
  }

  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (finished) onDone();
        else void upload();
      }}
    >
      <DialogHeader>
        <DialogTitle>Upload {rows.length === 1 ? "a sound" : `${rows.length} sounds`}</DialogTitle>
        <DialogDescription>WAV, MP3 or Ogg. Each file is checked and its length measured. Uploading a sound means you have the rights to use it; a licence is optional.</DialogDescription>
      </DialogHeader>
      <ul className="flex max-h-48 flex-col divide-y overflow-y-auto rounded-lg border text-sm">
        {rows.map((r) => (
          <li key={r.file.name + r.file.size} className="flex items-center gap-2 px-3 py-2">
            {r.state === "uploading" ? <Spinner /> : r.state === "done" ? <CheckIcon className="size-4 text-primary" /> : r.state === "failed" ? <CircleAlertIcon className="size-4 text-destructive" /> : <FileAudioIcon className="size-4 text-muted-foreground" />}
            <div className="min-w-0 flex-1">
              <div className="truncate">{r.file.name}</div>
              {r.error ? <div className="text-xs break-words text-destructive">{r.error}</div> : null}
            </div>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{(r.file.size / 1024 / 1024).toFixed(1)} MB</span>
          </li>
        ))}
      </ul>
      {!finished ? (
        <FieldGroup className="gap-3">
          <Field>
            <FieldLabel>Kind</FieldLabel>
            <KindToggle value={kind} onChange={setKind} />
          </Field>
          <Field>
            <FieldLabel htmlFor="up-tags">Mood tags</FieldLabel>
            <Input id="up-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="chiptune, upbeat, loop" />
            <FieldDescription>For every file; edit each one later. Claude matches these with a style&apos;s music and effect tags.</FieldDescription>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            {kind === "music" ? (
              <Field>
                <FieldLabel htmlFor="up-tempo">Tempo (bpm)</FieldLabel>
                <Input id="up-tempo" value={tempo} onChange={(e) => setTempo(e.target.value)} inputMode="numeric" placeholder="Optional" />
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="up-license">Licence</FieldLabel>
              <Input id="up-license" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="Optional" />
            </Field>
          </div>
        </FieldGroup>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          {finished ? "Close" : busy ? "Uploading" : `Upload ${rows.length > 1 ? `${rows.length} files` : "file"}`}
        </Button>
      </DialogFooter>
    </form>
  );
}
