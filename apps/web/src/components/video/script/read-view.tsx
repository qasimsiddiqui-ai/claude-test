"use client";

// The whole narration as continuous text, scene by scene, for reading it out
// loud. Follows the preview while it plays, like a teleprompter.

import { useEffect, useMemo, useRef } from "react";
import { resolveTiming, spokenWords, type Timeline } from "@studio/video-spec";
import { cn } from "cn";
import { formatMs } from "../bits";
import type { DraftSpec } from "../types";
import { Marked } from "./marked-text";

export function ReadView({
  draft,
  timeline,
  lineId,
  playing,
  onPickLine,
}: {
  draft: DraftSpec;
  /** Timing of the draft as previewed; null while the draft cannot be previewed. */
  timeline: Timeline | null;
  /** The line being spoken in the preview. */
  lineId: string | null;
  playing: boolean;
  onPickLine: (frame: number) => void;
}) {
  const words = draft.scenes.reduce((n, s) => n + s.lines.reduce((m, l) => m + spokenWords(l.text), 0), 0);
  const pace = resolveTiming(draft.meta).wordsPerSecond;
  const { lineStart, sceneStart } = useMemo(
    () => ({
      lineStart: new Map(timeline?.scenes.flatMap((s) => s.lines.map((l) => [l.lineId, l.startFrame] as const)) ?? []),
      sceneStart: new Map(timeline?.scenes.map((s) => [s.sceneId, s.startFrame] as const) ?? []),
    }),
    [timeline],
  );

  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!playing || !lineId) return;
    container.current?.querySelector(`[data-line="${CSS.escape(lineId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [lineId, playing]);

  return (
    <section className="rounded-xl border bg-card" aria-label="Read the script">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b px-4 py-2.5 text-sm">
        <h3 className="font-medium">Narration</h3>
        <span className="text-muted-foreground">
          <span className="font-mono tabular-nums text-foreground">{words}</span> words
        </span>
        <span className="text-muted-foreground">
          about <span className="font-mono tabular-nums text-foreground">{Math.round(words / pace)} s</span> to read at {pace} words/s
        </span>
        {timeline ? (
          <span className="text-muted-foreground">
            video <span className="font-mono tabular-nums text-foreground">{formatMs((timeline.totalFrames / timeline.fps) * 1000)}</span>
          </span>
        ) : null}
      </header>
      <div ref={container} className="flex flex-col gap-5 px-4 py-4 sm:px-6">
        {draft.scenes.map((scene, i) => {
          const start = sceneStart.get(scene.id);
          return (
            <div key={scene.id} className="grid gap-1 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-4">
              <div className="flex items-baseline gap-2 font-mono text-[11px] text-muted-foreground sm:flex-col sm:gap-0.5 sm:pt-1.5">
                <span>
                  {String(i + 1).padStart(2, "0")} · {scene.type || "untyped"}
                </span>
                {start !== undefined && timeline ? <span className="tabular-nums">{formatMs((start / timeline.fps) * 1000)}</span> : null}
              </div>
              <p className="text-lg leading-relaxed text-pretty">
                {scene.lines.map((line) => {
                  const at = lineStart.get(line.id);
                  const speaking = playing && line.id === lineId;
                  return (
                    <span key={line.id}>
                      <span
                        data-line={line.id}
                        role={at !== undefined ? "button" : undefined}
                        tabIndex={at !== undefined ? 0 : undefined}
                        onClick={() => at !== undefined && onPickLine(at)}
                        onKeyDown={(e) => {
                          if (at !== undefined && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onPickLine(at);
                          }
                        }}
                        className={cn(
                          "rounded-md px-0.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          at !== undefined && "cursor-pointer hover:bg-muted",
                          speaking ? "bg-primary/10 text-foreground" : playing ? "text-muted-foreground" : "",
                        )}
                      >
                        {line.text.trim() ? <Marked text={line.text} /> : <span className="text-muted-foreground italic">(empty line)</span>}
                      </span>{" "}
                    </span>
                  );
                })}
              </p>
            </div>
          );
        })}
      </div>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">Click a sentence to hear it in the preview. Edit the words in the Scenes view.</p>
    </section>
  );
}
