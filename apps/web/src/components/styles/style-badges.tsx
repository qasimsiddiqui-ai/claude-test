// Draft / published / legacy, the same on every styles screen.

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function StyleStatusBadges({ status, legacy, className }: { status: string; legacy: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      {status === "draft" ? (
        <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
          Draft
        </Badge>
      ) : (
        <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          Published
        </Badge>
      )}
      {legacy ? (
        <Badge variant="outline" className="text-muted-foreground">
          Legacy
        </Badge>
      ) : null}
    </span>
  );
}

export function SizeChip({ size, range }: { size: string; range?: { min: number; max: number } }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
      {size}
      {range ? <span className="font-sans text-muted-foreground">{range.min}–{range.max} s</span> : null}
    </span>
  );
}
