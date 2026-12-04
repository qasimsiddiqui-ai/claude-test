"use client";

import Link from "next/link";
import { BookUpIcon, FileJsonIcon, LibraryBigIcon, MusicIcon, TableIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ASSET_KIND_NAMES, KindIcon, Thumb } from "@/components/library/asset-grid";
import { formatLength } from "@/components/library/sound-list";
import { PlayButton } from "@/components/library/play-button";
import { promoteAssetAction } from "@/server/actions/library";
import { CopyButton, formatBytes, Section } from "../bits";
import type { Detail } from "../types";
import { stableUrl, useVideo } from "../video-context";

type DetailAsset = Detail["assets"][number];
const PROMOTABLE = ["parts", "svg", "model", "image"];

/** "Promote to Library", or a link to the entry once it is there. */
export function PromoteButton({ assetId, libraryId, kind, name }: { assetId: string; libraryId: string | null; kind: string; name: string }) {
  const { videoId, run } = useVideo();
  if (!PROMOTABLE.includes(kind)) return null;
  if (libraryId)
    return (
      <Button variant="ghost" size="xs" nativeButton={false} render={<Link href="/library?tab=assets" />}>
        <LibraryBigIcon data-icon="inline-start" />
        In Library
      </Button>
    );
  return (
    <Button variant="outline" size="xs" onClick={() => run(() => promoteAssetAction(videoId, assetId), { success: `${name} is in the Library now, for later videos in this style.` })}>
      <BookUpIcon data-icon="inline-start" />
      Promote to Library
    </Button>
  );
}

function Summary({ a }: { a: DetailAsset }) {
  const s = (a.summary ?? {}) as Record<string, unknown>;
  const line = (() => {
    switch (a.kind) {
      case "parts":
        return `${s.parts ?? "?"} parts · about ${s.triangles ?? "?"} triangles`;
      case "svg":
        return `${s.elements ?? "?"} elements${s.viewBox ? ` · ${(s.viewBox as number[]).slice(2).join("×")}` : ""}`;
      case "model": {
        const b = s.bounds as { size: number[] } | null;
        return `${String(s.format ?? "").toUpperCase()} · ${s.triangles ?? "?"} triangles · ${(s.materials as string[] | undefined)?.length ?? 0} materials${b ? ` · ${b.size.map((n) => +n.toPrecision(2)).join("×")}` : ""}`;
      }
      case "data":
        return `${s.rows ?? "?"} rows · ${((s.columns as { name: string }[] | undefined) ?? []).map((c) => c.name).join(", ")}`;
      case "sound":
        return `${s.codec ?? "audio"} · ${formatLength(a.durationMs)}`;
      case "sound_recipe":
        return `${s.generator ?? "recipe"} · ${s.bpm ?? "?"} bpm · ${s.key ?? ""} · ${s.bars ?? "?"} bars`;
      default:
        return null;
    }
  })();
  return line ? <p className="truncate text-muted-foreground" title={line}>{line}</p> : null;
}

function Visual({ a }: { a: DetailAsset }) {
  if (a.kind === "sound")
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-muted">
        <MusicIcon className="size-6 text-muted-foreground" />
        <PlayButton url={stableUrl(a.id, a.url)} label={a.name ?? "sound"} />
      </div>
    );
  if (a.kind === "data" || a.kind === "sound_recipe")
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 bg-muted text-xs text-muted-foreground">
        {a.kind === "data" ? <TableIcon className="size-6" /> : <FileJsonIcon className="size-6" />}
        {ASSET_KIND_NAMES[a.kind]}
      </div>
    );
  return <Thumb kind={a.kind} url={a.thumbUrl ? stableUrl(`${a.id}:thumb`, a.thumbUrl) : null} name={a.name ?? a.kind} still={a.thumbIsStill} />;
}

/** Every description asset of the video, with a preview and "Promote to Library". */
export function AssetsSection() {
  const { data } = useVideo();
  const assets = data.assets;
  return (
    <Section
      title="Objects, SVGs, models, data and sound"
      description={
        assets.length
          ? `${assets.length} asset${assets.length > 1 ? "s" : ""}, ${assets.filter((a) => a.used).length} used. Claude uploads these with upload_asset (each is checked; SVGs are sanitised) or takes them from the Library.`
          : "Assets Claude designs for this video: parts-kit objects, SVGs, 3D models, data tables, audio files and sound recipes."
      }
    >
      {assets.length === 0 ? (
        <Empty className="border border-dashed py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <KindIcon kind="parts" />
            </EmptyMedia>
            <EmptyTitle>No assets yet</EmptyTitle>
            <EmptyDescription>Claude adds them over MCP with upload_asset, or takes them from the Library with use_library_item.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3">
          {assets.map((a) => (
            <li key={a.id} className="flex flex-col overflow-hidden rounded-lg border bg-background">
              <div className="relative">
                <Visual a={a} />
                <div className="absolute top-2 left-2 flex gap-1">
                  {a.used ? <Badge className="bg-primary/90 shadow-sm">Used</Badge> : <Badge variant="secondary" className="shadow-sm">Not used</Badge>}
                  {a.library ? (
                    <Badge variant="secondary" className="shadow-sm">
                      From Library
                    </Badge>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium" title={a.name ?? undefined}>
                      {a.name}
                    </div>
                    <div className="truncate text-muted-foreground">
                      {ASSET_KIND_NAMES[a.kind] ?? a.kind}
                      {a.sizeBytes ? ` · ${formatBytes(a.sizeBytes)}` : ""}
                    </div>
                  </div>
                  {a.warnings.length ? (
                    <Badge variant="outline" className="shrink-0 gap-1 font-normal" title={a.warnings.map((w) => w.message).join("\n")}>
                      <TriangleAlertIcon />
                      {a.warnings.length}
                    </Badge>
                  ) : null}
                </div>
                <Summary a={a} />
                <div className="mt-auto flex flex-wrap items-center gap-1 pt-1.5">
                  <code className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]" title={a.ref}>
                    {a.ref}
                  </code>
                  <CopyButton value={a.ref} label="Copy reference" />
                  <PromoteButton assetId={a.id} libraryId={a.libraryId} kind={a.kind} name={a.name ?? a.kind} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
