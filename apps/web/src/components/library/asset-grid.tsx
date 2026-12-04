"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BoxIcon, ImageIcon, PuzzleIcon, ShapesIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/settings/confirm";
import { removeLibraryItemAction } from "@/server/actions/library";
import type { LibraryAssetView } from "@/server/core/library";

export const ASSET_KIND_NAMES: Record<string, string> = { parts: "Parts object", svg: "SVG", model: "3D model", image: "Image", data: "Data table", sound: "Audio", sound_recipe: "Sound recipe" };

export function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = kind === "model" ? BoxIcon : kind === "parts" ? PuzzleIcon : kind === "svg" ? ShapesIcon : ImageIcon;
  return <Icon className={className} aria-hidden />;
}

/**
 * A thumbnail: the newest preview still of a parts object, a model or an SVG
 * (restyled, from preview_asset), else the SVG or image itself (an SVG in an
 * <img> cannot run script), or a placeholder.
 */
export function Thumb({ kind, url, name, still = false }: { kind: string; url: string | null; name: string; still?: boolean }) {
  return (
    <div className="relative aspect-[4/3] bg-muted bg-[linear-gradient(45deg,var(--color-muted)_25%,transparent_25%,transparent_75%,var(--color-muted)_75%),linear-gradient(45deg,var(--color-muted)_25%,transparent_25%,transparent_75%,var(--color-muted)_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px]">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links
        <img src={url} alt={name} loading="lazy" className={still ? "absolute inset-0 size-full object-cover" : "absolute inset-0 size-full object-contain p-3"} />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-muted text-xs text-muted-foreground">
          <KindIcon kind={kind} className="size-6" />
          {kind === "model" || kind === "parts" || kind === "svg" ? "Preview it with preview_asset" : "No preview"}
        </div>
      )}
    </div>
  );
}

/** Library assets as cards: thumbnail, name, kind, style, the video it came from; remove when `removable`. */
export function AssetGrid({ assets, removable, showStyle = true }: { assets: LibraryAssetView[]; removable: boolean; showStyle?: boolean }) {
  const router = useRouter();
  return (
    <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {assets.map((a) => (
        <li key={a.id} className="flex flex-col overflow-hidden rounded-xl border bg-card">
          <Thumb kind={a.kind} url={a.thumbUrl} name={a.name} still={a.thumbIsStill} />
          <div className="flex flex-1 flex-col gap-1.5 p-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium" title={a.name}>
                  {a.name}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant="outline" className="gap-1 font-normal">
                    <KindIcon kind={a.kind} />
                    {ASSET_KIND_NAMES[a.kind] ?? a.kind}
                  </Badge>
                  {showStyle ? (
                    <Badge variant="secondary" className="font-normal">
                      <Link href={`/styles/${a.styleId}`} className="hover:underline">
                        {a.styleName} v{a.styleVersion}
                      </Link>
                    </Badge>
                  ) : null}
                  {a.tags.map((t) => (
                    <Badge key={t} variant="secondary" className="font-normal">
                      {t}
                    </Badge>
                  ))}
                </div>
              </div>
              {removable ? (
                <Confirm
                  trigger={
                    <Button variant="ghost" size="icon-xs" aria-label={`Remove ${a.name}`}>
                      <Trash2Icon />
                    </Button>
                  }
                  title={`Remove "${a.name}" from the Library?`}
                  description="Videos that already use it keep their own asset. It just stops being offered to new videos in its style."
                  confirmLabel="Remove"
                  onConfirm={async () => {
                    const r = await removeLibraryItemAction(a.id);
                    if (!r.ok) {
                      toast.error(r.error);
                      return true;
                    }
                    toast.success(`Removed ${a.name}.`);
                    router.refresh();
                  }}
                />
              ) : null}
            </div>
            <p className="mt-auto truncate pt-1 text-muted-foreground">
              {a.fromVideo ? (
                <>
                  From{" "}
                  <Link href={`/videos/${a.fromVideo.id}?tab=assets`} className="underline underline-offset-2 hover:text-foreground">
                    #{a.fromVideo.number} {a.fromVideo.title}
                  </Link>
                </>
              ) : (
                "Source video removed"
              )}
            </p>
            <code className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]" title={a.ref}>
              {a.ref}
            </code>
          </div>
        </li>
      ))}
    </ul>
  );
}
