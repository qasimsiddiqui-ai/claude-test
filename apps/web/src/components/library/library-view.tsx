"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AudioLinesIcon, ShapesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { LibraryPageView } from "@/server/core/library";
import { AssetGrid } from "./asset-grid";
import { SoundList } from "./sound-list";
import { SoundUpload } from "./sound-upload";

type Tab = "sounds" | "assets";

export function LibraryView({ data, initialTab }: { data: LibraryPageView; initialTab: Tab }) {
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [soundKind, setSoundKind] = useState<"all" | "music" | "effect">("all");
  const [style, setStyle] = useState<string>("all");
  const styles = useMemo(() => [...new Map(data.assets.map((a) => [a.styleId, a.styleName])).entries()], [data.assets]);
  const sounds = data.sounds.filter((s) => soundKind === "all" || s.kind === soundKind);
  const assets = data.assets.filter((a) => style === "all" || a.styleId === style);

  return (
    <Tabs
      value={tab}
      onValueChange={(v) => {
        setTab(v as Tab);
        router.replace(`${pathname}?tab=${v}`, { scroll: false });
      }}
      className="gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList>
          <TabsTrigger value="sounds">
            <AudioLinesIcon />
            Sounds <span className="text-muted-foreground tabular-nums">{data.sounds.length}</span>
          </TabsTrigger>
          <TabsTrigger value="assets">
            <ShapesIcon />
            Assets <span className="text-muted-foreground tabular-nums">{data.assets.length}</span>
          </TabsTrigger>
        </TabsList>
        {tab === "sounds" ? <SoundUpload /> : null}
      </div>

      <TabsContent value="sounds" className="flex flex-col gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Music tracks and sound effects for any style. Claude picks from these at Script, by their kind, tags and tempo, and names its pick with a one-line reason.</p>
        {data.sounds.length ? (
          <>
            <Filter value={soundKind} options={[["all", "All"], ["music", "Music"], ["effect", "Effects"]]} onChange={(v) => setSoundKind(v as typeof soundKind)} label="Kind" />
            {sounds.length ? <SoundList sounds={sounds} editable /> : <p className="text-sm text-muted-foreground">No {soundKind === "music" ? "music" : "effects"} yet.</p>}
          </>
        ) : (
          <Empty className="border border-dashed py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <AudioLinesIcon />
              </EmptyMedia>
              <EmptyTitle>No sounds yet</EmptyTitle>
              <EmptyDescription>Upload music tracks and effects (WAV, MP3 or Ogg), several at a time. Tag them with their mood so Claude can find them.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </TabsContent>

      <TabsContent value="assets" className="flex flex-col gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Objects, SVGs, models and images promoted from videos. Each is tagged with its style, and later videos in that style use it instead of drawing it again.</p>
        {data.assets.length ? (
          <>
            {styles.length > 1 ? <Filter value={style} options={[["all", "All styles"], ...styles]} onChange={setStyle} label="Style" /> : null}
            <AssetGrid assets={assets} removable />
          </>
        ) : (
          <Empty className="border border-dashed py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShapesIcon />
              </EmptyMedia>
              <EmptyTitle>No assets yet</EmptyTitle>
              <EmptyDescription>On a video&apos;s Assets tab, choose &ldquo;Promote to Library&rdquo; on a good asset, or ask Claude to promote_asset.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </TabsContent>
    </Tabs>
  );
}

function Filter({ value, options, onChange, label }: { value: string; options: [string, string][]; onChange: (v: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([v, name]) => (
        <Button key={v} type="button" size="xs" variant={value === v ? "default" : "outline"} role="radio" aria-checked={value === v} onClick={() => onChange(v)}>
          {name}
        </Button>
      ))}
    </div>
  );
}
