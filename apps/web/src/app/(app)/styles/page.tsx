import type { Metadata } from "next";
import Link from "next/link";
import { BlocksIcon, MicIcon, MicOffIcon, VideoIcon } from "lucide-react";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { SizeChip, StyleStatusBadges } from "@/components/styles/style-badges";
import { requirePageCtx } from "@/server/context";
import { stylesView, stylesWaitingNote } from "@/server/core/styles";

export const metadata: Metadata = { title: "Styles" };

export default async function StylesPage() {
  const ctx = await requirePageCtx();
  const styles = await stylesView(ctx);
  const waiting = stylesWaitingNote(ctx.role);
  return (
    <div className="flex flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Styles</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          A style is the look and sound many videos share: its style guide, blocks, camera moves and default voice. Styles are made in code; open one to
          read it, switch it on or off for this workspace, or make a video in it.
        </p>
      </div>
      {waiting ? (
        <p role="status" className="max-w-3xl rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          {waiting}
        </p>
      ) : null}
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {styles.map((s) => (
          <li key={s.id}>
            <Card className="group relative h-full transition-colors hover:bg-muted/30">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-baseline gap-x-2">
                  <Link href={`/styles/${s.id}`} className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">
                    {s.name}
                  </Link>
                  <span className="font-mono text-xs font-normal text-muted-foreground">v{s.version}</span>
                </CardTitle>
                <CardAction>
                  <StyleStatusBadges status={s.status} />
                </CardAction>
                <CardDescription className="line-clamp-3">{s.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-1.5" aria-label="Sizes">
                  {s.sizes.map((z) => (
                    <SizeChip key={z.size} size={z.size} range={z.lengthSeconds} />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <BlocksIcon className="size-3.5" />
                    {s.blockCount} block{s.blockCount === 1 ? "" : "s"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    {s.narrated ? <MicIcon className="size-3.5" /> : <MicOffIcon className="size-3.5" />}
                    {s.narrated ? "Narrated" : "No narration"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <VideoIcon className="size-3.5" />
                    {s.videoCount} video{s.videoCount === 1 ? "" : "s"}
                  </span>
                </div>
              </CardContent>
              <CardFooter className="mt-auto justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={s.enabled ? "size-2 rounded-full bg-emerald-500" : "size-2 rounded-full bg-muted-foreground/40"} />
                  {s.status === "draft" ? "Draft: for its pilots only" : s.enabled ? "On in this workspace" : "Off in this workspace"}
                </span>
                <span className="text-muted-foreground">{s.id}</span>
              </CardFooter>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
