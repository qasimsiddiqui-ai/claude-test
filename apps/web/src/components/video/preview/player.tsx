"use client";

// The Remotion player. Load it only through ./index.tsx (next/dynamic, no SSR),
// so Remotion stays out of the server and Worker bundles.

import { Component, useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { Short } from "@studio/renderer-remotion/compositions";
import { AlertTriangleIcon } from "lucide-react";
import { cn } from "cn";
import { formatMs } from "../bits";
import { playheadAt } from "./model";
import type { Playhead, VideoPreviewProps } from "./types";

export default function PreviewPlayer({ preview, controllerRef, onPlayhead, staleHint, sceneStrip = true, className }: VideoPreviewProps) {
  const { playable } = preview;
  const ref = useRef<PlayerRef>(null);
  const [head, setHead] = useState<Playhead>({ frame: 0, sceneId: null, lineId: null, playing: false });

  // Latest values for the player's event listeners.
  const timeline = playable?.timeline ?? null;
  const live = useRef({ timeline, onPlayhead, head });
  useEffect(() => {
    live.current = { timeline, onPlayhead, head };
  });

  const mounted = Boolean(playable);
  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    const update = () => {
      const { timeline: t, onPlayhead: cb, head: prev } = live.current;
      if (!t) return;
      const frame = p.getCurrentFrame();
      const at = playheadAt(t, frame);
      const next = { frame, ...at, playing: p.isPlaying() };
      // Re-render only when the scene, line or play state changes (frameupdate fires every frame).
      if (next.sceneId === prev.sceneId && next.lineId === prev.lineId && next.playing === prev.playing) return;
      live.current.head = next;
      setHead(next);
      cb?.(next);
    };
    const events = ["frameupdate", "seeked", "play", "pause", "ended"] as const;
    for (const e of events) p.addEventListener(e, update);
    update();
    return () => {
      for (const e of events) p.removeEventListener(e, update);
    };
  }, [mounted]);

  useEffect(() => {
    if (!controllerRef) return;
    controllerRef.current = {
      seek(frame, opts) {
        const p = ref.current;
        if (!p) return;
        p.seekTo(Math.max(0, Math.round(frame)));
        if (opts?.play) p.play();
      },
    };
    return () => {
      controllerRef.current = null;
    };
  }, [controllerRef]);

  if (!playable) {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        <Frame>
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-white/80">
            <AlertTriangleIcon className="size-5 text-amber-300" />
            <p className="font-medium text-white">Nothing to preview yet</p>
            <p className="text-xs text-white/60">{preview.error ?? "Fix the errors in the script to see it here."}</p>
          </div>
        </Frame>
      </div>
    );
  }

  const { props } = playable;
  const fps = playable.timeline.fps;
  const total = Math.max(1, playable.timeline.totalFrames);
  const seconds = (frame: number) => formatMs((frame / fps) * 1000);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Frame>
        <PlayerBoundary resetKey={playable}>
          <Player
            ref={ref}
            component={Short}
            inputProps={props}
            durationInFrames={total}
            fps={fps}
            compositionWidth={props.spec.meta.width ?? 1080}
            compositionHeight={props.spec.meta.height ?? 1920}
            controls
            showVolumeControls
            allowFullscreen
            clickToPlay
            doubleClickToFullscreen
            spaceKeyToPlayOrPause={false}
            moveToBeginningWhenEnded
            style={{ width: "100%", height: "100%" }}
            errorFallback={({ error }) => <Failure message={error.message} />}
          />
        </PlayerBoundary>
        {preview.stale ? (
          <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start gap-1.5 rounded-md bg-amber-950/85 px-2 py-1.5 text-[11px] leading-snug text-amber-100 shadow">
            <AlertTriangleIcon className="mt-px size-3 shrink-0" />
            <span>Showing the last valid version. {staleHint ?? "Fix the errors to update the preview."}</span>
          </div>
        ) : null}
      </Frame>

      {sceneStrip ? (
        <div className="flex h-6 gap-px overflow-hidden rounded-md" role="group" aria-label="Scenes">
          {playable.timeline.scenes.map((s, i) => {
            const active = head.sceneId === s.sceneId;
            return (
              <button
                key={s.sceneId}
                type="button"
                onClick={() => ref.current?.seekTo(s.startFrame)}
                style={{ flexGrow: Math.max(1, s.endFrame - s.startFrame) }}
                className={cn(
                  "min-w-0 basis-0 truncate px-1 text-[10px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted-foreground/20",
                )}
                aria-label={`Scene ${i + 1}, ${s.type}, from ${seconds(s.startFrame)}`}
                aria-current={active || undefined}
                title={`${i + 1}. ${s.type} · ${seconds(s.startFrame)}–${seconds(s.endFrame)}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      ) : null}

      <p className="text-[11px] leading-snug text-muted-foreground">
        <span className="font-mono tabular-nums text-foreground">{seconds(total)}</span>
        {" · "}
        {preview.lines === 0
          ? "no lines"
          : preview.voiced === preview.lines
            ? "every line voiced"
            : preview.voiced === 0
              ? "silent, timed at reading pace"
              : `${preview.voiced} of ${preview.lines} lines voiced, the rest silent at reading pace`}
      </p>
    </div>
  );
}

/** 9:16 frame that never gets taller than the viewport leaves room for. */
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[calc((100svh-11rem)*9/16)] overflow-hidden rounded-xl bg-neutral-950 shadow-sm ring-1 ring-foreground/10">
      {children}
    </div>
  );
}

function Failure({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 bg-neutral-950 p-6 text-center text-sm text-white/80">
      <AlertTriangleIcon className="size-5 text-amber-300" />
      <p className="font-medium text-white">The preview could not draw this script</p>
      <p className="line-clamp-4 font-mono text-[11px] text-white/60">{message}</p>
    </div>
  );
}

/** Keeps a crash in a composition inside the preview; tries again when the input changes. */
class PlayerBoundary extends Component<{ resetKey: unknown; children: React.ReactNode }, { error: Error | null; key: unknown }> {
  state: { error: Error | null; key: unknown } = { error: null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  static getDerivedStateFromProps(props: { resetKey: unknown }, state: { error: Error | null; key: unknown }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }
  render() {
    return this.state.error ? <Failure message={this.state.error.message} /> : this.props.children;
  }
}
