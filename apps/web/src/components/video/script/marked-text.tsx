"use client";

// Script-line markup made visible: *word* is the highlighted subtitle word.

import { parseRuns } from "@studio/video-spec";
import { cn } from "cn";
import { Textarea } from "@/components/ui/textarea";

/** A line's text with its *emphasis* drawn as the subtitle highlight (markers hidden). */
export function Marked({ text }: { text: string }) {
  return (
    <span>
      {parseRuns(text.replace(/\n/g, " ")).map((r, i) =>
        r.hl ? (
          <mark key={i} className="rounded-sm bg-amber-300/40 px-0.5 font-semibold text-inherit dark:bg-amber-400/25">
            {r.text}
          </mark>
        ) : (
          <span key={i}>{r.text}</span>
        ),
      )}
    </span>
  );
}

/**
 * A textarea that paints a highlight behind *emphasised* words. The backdrop
 * repeats the text (transparent) with the same box metrics, so the marks sit
 * exactly under the characters the user is typing.
 */
export function MarkedTextarea({ value, className, ...props }: React.ComponentProps<typeof Textarea> & { value: string }) {
  const box = "px-2.5 py-1.5 text-base leading-normal md:text-sm";
  return (
    <div className="relative">
      <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden rounded-lg border border-transparent break-words whitespace-pre-wrap text-transparent", box, className)}>
        {parseRuns(value).map((r, i) =>
          r.hl ? (
            <mark key={i} className="rounded-sm bg-amber-300/45 text-transparent dark:bg-amber-400/30">
              *{r.text}*
            </mark>
          ) : (
            <span key={i}>{r.text}</span>
          ),
        )}
        {/* Keeps a trailing newline's height, as the textarea does. */}
        {"​"}
      </div>
      <Textarea value={value} className={cn("relative min-h-8 resize-none", box, className)} {...props} />
    </div>
  );
}
