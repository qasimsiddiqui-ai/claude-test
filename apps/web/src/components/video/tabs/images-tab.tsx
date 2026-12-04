"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRightLeftIcon, CircleAlertIcon, ExternalLinkIcon, ImageIcon, ImagePlusIcon, LinkIcon, PencilIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { addImageFromUrlAction, createImageUploadAction, saveScriptAction, updateImageAction } from "@/server/actions/video";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CopyButton, formatBytes, Section } from "../bits";
import { StageCheck } from "../stage-check";
import type { DetailImage } from "../types";
import { stableUrl, useVideo } from "../video-context";
import { AssetsSection, PromoteButton } from "./assets-section";

const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/svg+xml", "image/gif"];

type Prov = { license: string; author: string; sourceUrl: string; label: string };
type DialogState =
  | { kind: "upload"; file: File }
  | { kind: "url" }
  | { kind: "edit"; image: DetailImage }
  | null;

export function ImagesTab() {
  const { data, videoId, run } = useVideo();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  function pick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!ACCEPT.includes(file.type)) {
      toast.error(`${file.name} is not a supported image. Use JPEG, PNG, WebP, SVG or GIF.`);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast.error("Images must be 20 MB or smaller.");
      return;
    }
    setDialog({ kind: "upload", file });
  }

  const used = data.images.filter((i) => i.used).length;

  /** Point every use of a missing asset ref in the script at an uploaded image, and save the script. */
  async function replaceMissing(image: DetailImage, missingId: string) {
    const spec = data.video.spec;
    if (!spec) return;
    const next = JSON.parse(JSON.stringify(spec).split(JSON.stringify(`asset:${missingId}`)).join(JSON.stringify(image.ref)));
    const draft = data.specIssues.some((i) => i.severity === "error");
    const res = await run(() => saveScriptAction(videoId, next, { allowErrors: draft }));
    if (res.ok && !res.saved) toast.error("The script has errors, so it was not changed. Fix them in the Script tab first.");
    else if (res.ok) toast.success(`The script now uses ${image.label || image.filename} in place of asset:${missingId}.`);
  }

  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="assets" hide={(code) => code === "assets.missing"} />

      {data.missingImages.length ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>
            The script uses {data.missingImages.length} image{data.missingImages.length > 1 ? "s" : ""} that {data.missingImages.length > 1 ? "are" : "is"} not uploaded
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {data.missingImages.map((id) => (
                <li key={id}>
                  <code className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-xs">asset:{id}</code>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-foreground/80">Add each image below, then choose &ldquo;Use for&rdquo; on it to put it in the script in place of the missing reference.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      <Section
        title="Images"
        description={
          data.images.length
            ? `${data.images.length} image${data.images.length > 1 ? "s" : ""}, ${used} used in the script. Every image needs a licence and an author for the credit line.`
            : "Photos, logos and flags the script refers to as asset:<id>."
        }
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "url" })}>
              <LinkIcon data-icon="inline-start" />
              Add from URL
            </Button>
            <Button size="sm" onClick={() => fileInput.current?.click()}>
              <UploadIcon data-icon="inline-start" />
              Upload
            </Button>
          </>
        }
      >
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = "";
          }}
        />
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files);
          }}
          className={cn("rounded-lg transition-colors", dragging && "bg-primary/5 ring-2 ring-primary/40 ring-dashed")}
        >
          {data.images.length === 0 ? (
            <Empty className="border border-dashed py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ImagePlusIcon />
                </EmptyMedia>
                <EmptyTitle>No images yet</EmptyTitle>
                <EmptyDescription>
                  Drop an image here, upload one, or add one from a link. Claude can also add images with their licence through MCP.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {data.images.map((img) => (
                <ImageCard key={img.id} image={img} missing={data.missingImages} onUseFor={(id) => replaceMissing(img, id)} onEdit={() => setDialog({ kind: "edit", image: img })} />
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="flex h-full min-h-40 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground outline-none hover:bg-muted/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <ImagePlusIcon className="size-5" />
                  Drop or choose an image
                </button>
              </li>
            </ul>
          )}
        </div>
      </Section>

      <AssetsSection />

      <ProvenanceDialog state={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function ImageCard({ image, missing, onUseFor, onEdit }: { image: DetailImage; missing: string[]; onUseFor: (missingId: string) => void; onEdit: () => void }) {
  const missingCredit = !image.license || !image.author;
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border bg-background">
      <div className="relative aspect-[4/3] bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links */}
        <img src={stableUrl(image.id, image.url)} alt={image.label ?? image.filename ?? "Image"} loading="lazy" className="absolute inset-0 size-full object-contain" />
        <div className="absolute top-2 left-2 flex gap-1">
          {image.used ? <Badge className="bg-primary/90 shadow-sm">Used in script</Badge> : <Badge variant="secondary" className="shadow-sm">Not used</Badge>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium" title={image.label ?? image.filename ?? undefined}>
              {image.label || image.filename || "Untitled image"}
            </div>
            <div className="truncate text-muted-foreground">
              {image.filename}
              {image.sizeBytes ? ` · ${formatBytes(image.sizeBytes)}` : ""}
            </div>
          </div>
          <Button variant="ghost" size="icon-xs" onClick={onEdit} aria-label={`Edit credits of ${image.label || image.filename}`}>
            <PencilIcon />
          </Button>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
          <dt className="text-muted-foreground">Licence</dt>
          <dd className={cn("truncate", !image.license && "text-destructive")}>{image.license || "Missing"}</dd>
          <dt className="text-muted-foreground">Author</dt>
          <dd className={cn("truncate", !image.author && "text-destructive")}>{image.author || "Missing"}</dd>
          {image.sourceUrl ? (
            <>
              <dt className="text-muted-foreground">Source</dt>
              <dd className="truncate">
                <a href={image.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex max-w-full items-center gap-1 underline underline-offset-2 hover:text-foreground">
                  <span className="truncate">{hostOf(image.sourceUrl)}</span>
                  <ExternalLinkIcon className="size-3 shrink-0" />
                </a>
              </dd>
            </>
          ) : null}
        </dl>
        <div className="mt-auto flex flex-wrap items-center gap-1 pt-1.5">
          <code className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]" title={image.ref}>
            {image.ref}
          </code>
          <CopyButton value={image.ref} label="Copy reference" />
          {!missingCredit ? <PromoteButton assetId={image.id} libraryId={image.libraryId} kind="image" name={image.label || image.filename || "The image"} /> : null}
          {missing.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="xs" />}>
                <ArrowRightLeftIcon data-icon="inline-start" />
                Use for
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Replace a missing image in the script</DropdownMenuLabel>
                  {missing.map((id) => (
                    <DropdownMenuItem key={id} onClick={() => onUseFor(id)} className="font-mono text-xs">
                      asset:{id}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        {missingCredit ? <p className="text-destructive">Add a licence and an author before the video can leave Assets.</p> : null}
      </div>
    </li>
  );
}

function hostOf(u: string) {
  try {
    return new URL(u).host.replace(/^www\./, "");
  } catch {
    return u;
  }
}

function ProvenanceDialog({ state, onClose }: { state: DialogState; onClose: () => void }) {
  return (
    <Dialog open={state !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-md">{state ? <ProvenanceForm key={state.kind === "edit" ? state.image.id : state.kind} state={state} onDone={onClose} /> : null}</DialogContent>
    </Dialog>
  );
}

function ProvenanceForm({ state, onDone }: { state: NonNullable<DialogState>; onDone: () => void }) {
  const { videoId, run, refresh } = useVideo();
  const initial: Prov =
    state.kind === "edit"
      ? { license: state.image.license ?? "", author: state.image.author ?? "", sourceUrl: state.image.sourceUrl ?? "", label: state.image.label ?? "" }
      : { license: "", author: "", sourceUrl: "", label: state.kind === "upload" ? state.file.name.replace(/\.[^.]+$/, "") : "" };
  const [p, setP] = useState<Prov>(initial);
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [preview] = useState(() => (state.kind === "upload" ? URL.createObjectURL(state.file) : null));
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const missing = {
    license: !p.license.trim(),
    author: !p.author.trim(),
    label: !p.label.trim(),
    url: state.kind === "url" && !/^https?:\/\/\S+$/i.test(imageUrl.trim()),
  };
  const invalid = missing.license || missing.author || missing.label || missing.url;
  const provenance = { license: p.license.trim(), author: p.author.trim(), sourceUrl: p.sourceUrl.trim() || null, label: p.label.trim() || null };

  async function submit() {
    setTouched(true);
    if (invalid) return;
    setError(null);
    if (state.kind === "edit") {
      setBusy("Saving");
      const r = await run(() => updateImageAction(videoId, state.image.id, provenance), { quiet: true, success: "Credits saved." });
      setBusy(null);
      if (r.ok) onDone();
      else setError(r.error);
      return;
    }
    if (state.kind === "url") {
      setBusy("Fetching the image");
      const r = await run(() => addImageFromUrlAction(videoId, { url: imageUrl.trim(), ...provenance }), { quiet: true, success: "Image added." });
      setBusy(null);
      if (r.ok) onDone();
      else setError(r.error);
      return;
    }
    const file = state.file;
    setBusy("Preparing upload");
    const r = await createImageUploadAction(videoId, { filename: file.name, contentType: file.type, sizeBytes: file.size, provenance });
    if (!r.ok) {
      setBusy(null);
      setError(r.error);
      return;
    }
    setBusy("Uploading");
    try {
      const res = await fetch(r.uploadUrl, { method: "PUT", body: file, headers: { "content-type": file.type } });
      if (!res.ok) throw new Error(`Upload failed (HTTP ${res.status}).`);
    } catch (e) {
      setBusy(null);
      setError((e as Error).message || "Upload failed.");
      await refresh();
      return;
    }
    setBusy(null);
    toast.success(`${file.name} uploaded.`);
    await refresh();
    onDone();
  }

  const title = state.kind === "edit" ? "Edit image credits" : state.kind === "url" ? "Add an image from a link" : "Upload image";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="grid min-w-0 gap-4"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>The licence and author go into the credit line shown at the end of the video.</DialogDescription>
      </DialogHeader>
      {state.kind === "upload" ? (
        <div className="flex items-center gap-3 rounded-lg border p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
          {preview ? <img src={preview} alt="" className="size-14 rounded object-cover" /> : <ImageIcon />}
          <div className="min-w-0 text-xs">
            <div className="truncate font-medium">{state.file.name}</div>
            <div className="text-muted-foreground">{formatBytes(state.file.size)}</div>
          </div>
        </div>
      ) : null}
      <FieldGroup className="gap-3">
        {state.kind === "url" ? (
          <Field data-invalid={touched && missing.url}>
            <FieldLabel htmlFor="img-url">Image link</FieldLabel>
            <Input id="img-url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://upload.wikimedia.org/…/photo.jpg" inputMode="url" autoFocus aria-invalid={touched && missing.url} />
            <FieldDescription>A direct link to a JPEG, PNG, WebP, SVG or GIF file.</FieldDescription>
            {touched && missing.url ? <FieldError>Paste a direct http(s) link to the image.</FieldError> : null}
          </Field>
        ) : null}
        <Field data-invalid={touched && missing.label}>
          <FieldLabel htmlFor="img-label">Label</FieldLabel>
          <Input id="img-label" value={p.label} onChange={(e) => setP({ ...p, label: e.target.value })} placeholder="e.g. SUPARCO launch pad, 2024" aria-invalid={touched && missing.label} />
          {touched && missing.label ? <FieldError>Say what the image shows.</FieldError> : null}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field data-invalid={touched && missing.license}>
            <FieldLabel htmlFor="img-license">Licence</FieldLabel>
            <Input id="img-license" value={p.license} onChange={(e) => setP({ ...p, license: e.target.value })} placeholder="CC BY-SA 4.0" aria-invalid={touched && missing.license} />
            {touched && missing.license ? <FieldError>Required.</FieldError> : null}
          </Field>
          <Field data-invalid={touched && missing.author}>
            <FieldLabel htmlFor="img-author">Author</FieldLabel>
            <Input id="img-author" value={p.author} onChange={(e) => setP({ ...p, author: e.target.value })} placeholder="Photographer or owner" aria-invalid={touched && missing.author} />
            {touched && missing.author ? <FieldError>Required.</FieldError> : null}
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="img-source">Source page</FieldLabel>
          <Input id="img-source" value={p.sourceUrl} onChange={(e) => setP({ ...p, sourceUrl: e.target.value })} placeholder="https://commons.wikimedia.org/wiki/File:…" inputMode="url" />
          <FieldDescription>{state.kind === "url" ? "Optional. Defaults to the image link." : "Where the image and its licence can be checked."}</FieldDescription>
        </Field>
      </FieldGroup>
      {error ? (
        <p className="text-sm break-all text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="submit" disabled={busy !== null}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          {busy ?? (state.kind === "edit" ? "Save credits" : state.kind === "url" ? "Add image" : "Upload")}
        </Button>
      </DialogFooter>
    </form>
  );
}
