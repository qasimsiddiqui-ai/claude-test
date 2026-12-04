import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ImageIcon, MicIcon, MicOffIcon, MoveIcon } from "lucide-react";
import { STEP_LABELS, type Step } from "@studio/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StageStatusBadge } from "@/components/stage-status-badge";
import { MakeVideoButton, StyleSwitch } from "@/components/styles/style-actions";
import { SizeChip, StyleStatusBadges } from "@/components/styles/style-badges";
import { Markdown } from "@/components/video/markdown";
import { stageStatusLabel } from "@/lib/stage-style";
import { requirePageCtx } from "@/server/context";
import { styleView, type StyleView } from "@/server/core/styles";
import { styleLibraryView } from "@/server/core/library";
import { AssetGrid } from "@/components/library/asset-grid";
import { SoundList } from "@/components/library/sound-list";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { id } = await params;
    const ctx = await requirePageCtx();
    const s = await styleView(ctx, decodeURIComponent(id));
    return { title: s ? `${s.name} · Styles` : "Style not found" };
  } catch {
    return { title: "Style" };
  }
}

export default async function StylePage({ params }: Props) {
  const { id } = await params;
  const ctx = await requirePageCtx();
  const s = await styleView(ctx, decodeURIComponent(id));
  if (!s) notFound();
  const library = await styleLibraryView(ctx, s.id);

  const switchNote =
    s.status === "draft"
      ? "A draft style is used only by its pilot videos until the owner publishes it."
      : s.canSwitch
        ? "Switched-on styles are offered when making a video. Videos already made keep their style."
        : "Owners and admins switch styles on or off.";

  return (
    <div className="@container/main flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
      <header className="flex flex-col gap-4">
        <Button variant="ghost" size="sm" className="-ml-2 self-start" nativeButton={false} render={<Link href="/styles" />}>
          <ArrowLeftIcon data-icon="inline-start" />
          Styles
        </Button>
        <div className="flex flex-col gap-4 @4xl/main:flex-row @4xl/main:items-start @4xl/main:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight">{s.name}</h1>
              <span className="font-mono text-sm text-muted-foreground">
                {s.id} v{s.version}
              </span>
              <StyleStatusBadges status={s.status} legacy={s.legacy} />
            </div>
            <p className="max-w-2xl text-sm text-muted-foreground">{s.description}</p>
            {s.legacy ? (
              <p className="max-w-2xl text-xs text-muted-foreground">
                A legacy style: one of the first four styles, kept as a working path until the new styles are published.
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-col gap-4 rounded-xl border bg-card p-4 @4xl/main:w-80">
            <StyleSwitch styleId={s.id} name={s.name} enabled={s.enabled} canSwitch={s.canSwitch} reason={switchNote} />
            <MakeVideoButton styleId={s.id} disabledReason={s.startBlocked} />
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 @5xl/main:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Style guide" description="What Claude follows when making a video in this style: look, pacing, camera and script formula.">
            <div className="max-h-[36rem] overflow-y-auto pr-1">
              <Markdown source={s.guide} />
            </div>
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Sizes" description="The sizes this style draws, and how long a video of each may run.">
            <ul className="flex flex-col divide-y">
              {s.sizes.map((z) => (
                <li key={z.size} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="text-sm">{z.label}</span>
                  <span className="text-right text-xs text-muted-foreground tabular-nums">
                    {z.lengthSeconds.min}–{z.lengthSeconds.max} s
                    <span className="block">best {z.targetSeconds.min}–{z.targetSeconds.max} s</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Voice and sound" description="Defaults; each video may choose its own voice, music and effects at Script.">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Voice</dt>
              <dd>
                {s.sound.narration ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MicIcon className="size-3.5 text-muted-foreground" />
                    <span className="font-mono text-xs">
                      {s.sound.narration.voice.provider}/{s.sound.narration.voice.voiceId}
                    </span>
                    {s.sound.narration.speed !== 1 ? <span className="text-xs text-muted-foreground">at {s.sound.narration.speed}×</span> : null}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <MicOffIcon className="size-3.5" />
                    No narration: the Voice step is skipped
                  </span>
                )}
              </dd>
              <dt className="text-muted-foreground">Music</dt>
              <dd>
                <Tags tags={s.sound.musicTags} />
              </dd>
              <dt className="text-muted-foreground">Effects</dt>
              <dd>
                <Tags tags={s.sound.effectTags} />
              </dd>
            </dl>
          </Panel>
          <Panel title={`Camera moves (${s.cameraMoves.length})`} description="Named moves a scene can use, tuned per video.">
            {s.cameraMoves.length === 0 ? (
              <p className="text-sm text-muted-foreground">This style has no camera moves.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {s.cameraMoves.map((m) => (
                  <li key={m.id} className="flex gap-2.5">
                    <MoveIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 text-sm">
                      <span className="font-medium">{m.name}</span> <span className="font-mono text-[11px] text-muted-foreground">{m.id}</span>
                      <p className="text-xs text-muted-foreground">{m.description}</p>
                      {m.usedBy?.length ? <p className="font-mono text-[11px] text-muted-foreground">used by {m.usedBy.join(", ")}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel title={`Blocks (${s.blocks.length})`} description="The kinds of scene this style draws, each filled with a video's content.">
        <ul className="grid grid-cols-1 items-start gap-3 @3xl/main:grid-cols-2 @7xl/main:grid-cols-3">
          {s.blocks.map((b) => (
            <BlockCard key={b.type} block={b} />
          ))}
        </ul>
      </Panel>

      <Panel
        title={`In the Library (${library.assets.length + library.sounds.length})`}
        description={`Assets promoted from ${s.name} videos, which later videos in it reuse; and sounds tagged with its music or effect tags.`}
      >
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">Assets</h3>
            {library.assets.length ? (
              <AssetGrid assets={library.assets} removable={false} showStyle={false} />
            ) : (
              <p className="text-sm text-muted-foreground">None yet. Promote a good asset from a video&apos;s Assets tab.</p>
            )}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">Sounds that match</h3>
            {library.sounds.length ? (
              <SoundList sounds={library.sounds} editable={false} />
            ) : (
              <p className="text-sm text-muted-foreground">
                No Library sound carries the tags {[...s.sound.musicTags, ...s.sound.effectTags].slice(0, 6).join(", ") || "of this style"} yet.{" "}
                <Link href="/library" className="underline underline-offset-2">
                  Upload sounds
                </Link>
                .
              </p>
            )}
          </section>
          <p className="text-xs text-muted-foreground">
            <Link href="/library" className="underline underline-offset-2">
              Open the Library
            </Link>{" "}
            to upload sounds or remove entries.
          </p>
        </div>
      </Panel>

      <Panel title={`Videos in ${s.name} (${s.videos.length})`} description="Every video in this workspace made in this style, in any version.">
        <VideoList videos={s.videos} />
      </Panel>
    </div>
  );
}

function Panel({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card text-card-foreground">
      <header className="border-b px-4 py-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (!tags.length) return <span className="text-muted-foreground">None</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <Badge key={t} variant="secondary" className="font-normal">
          {t}
        </Badge>
      ))}
    </span>
  );
}

function BlockCard({ block }: { block: StyleView["blocks"][number] }) {
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-lg border">
      <div className="flex h-20 items-center justify-center gap-2 border-b border-dashed bg-muted/40 text-xs text-muted-foreground">
        <ImageIcon className="size-4" />
        No sample still yet
      </div>
      <div className="flex flex-col gap-2 p-3">
        <div>
          <h3 className="font-mono text-sm font-medium">{block.type}</h3>
          {block.description ? <p className="text-xs text-muted-foreground">{block.description}</p> : null}
        </div>
        {block.cues?.length ? (
          <p className="text-xs text-muted-foreground">
            Line cues: <span className="font-mono">{block.cues.join(", ")}</span>
          </p>
        ) : null}
        {block.fields.length ? (
          <ul className="flex flex-col divide-y rounded-md border text-xs">
            {block.fields.map((f) => (
              <li key={f.name} className="flex flex-col gap-0.5 px-2.5 py-1.5">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-mono font-medium">{f.name}</span>
                  <span className="text-muted-foreground">{f.type}</span>
                  {f.required ? <span className="text-[10px] tracking-wide text-muted-foreground uppercase">required</span> : null}
                </span>
                {f.description ? <span className="text-muted-foreground">{f.description}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Only narration lines.</p>
        )}
      </div>
    </li>
  );
}

function VideoList({ videos }: { videos: StyleView["videos"] }) {
  if (videos.length === 0) {
    return (
      <Empty className="border border-dashed py-8">
        <EmptyHeader>
          <EmptyTitle>No videos in this style yet</EmptyTitle>
          <EmptyDescription>Make one with the button at the top of the page.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <div className="-mx-4 -my-4 overflow-x-auto">
      <Table className="min-w-[560px]">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Video</TableHead>
            <TableHead>Size</TableHead>
            <TableHead>Step</TableHead>
            <TableHead className="pr-4">Version</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {videos.map((v) => (
            <TableRow key={v.id} className="relative">
              <TableCell className="max-w-72 pl-4">
                <Link href={`/videos/${v.id}`} className="flex min-w-0 items-center gap-1.5 font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
                  <span className="text-muted-foreground tabular-nums">#{v.number}</span>
                  <span className="truncate">{v.title}</span>
                  {v.pilot ? <Badge variant="outline">Pilot</Badge> : null}
                </Link>
              </TableCell>
              <TableCell>
                <SizeChip size={v.size} />
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  <span className="text-sm">{STEP_LABELS[v.step as Step] ?? v.step}</span>
                  <StageStatusBadge status={v.finishedAt ? "done" : v.stepStatus} label={stageStatusLabel(v.stepStatus, Boolean(v.finishedAt))} />
                </span>
              </TableCell>
              <TableCell className="pr-4 font-mono text-xs text-muted-foreground">v{v.styleVersion}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
