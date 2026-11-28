import { cn } from "@/lib/utils";
import { stageStatusStyle } from "@/lib/stage-style";

export function StageStatusBadge({ status, className, label }: { status: string; className?: string; label?: string }) {
  const style = stageStatusStyle(status);
  return (
    <span
      data-slot="stage-status-badge"
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium whitespace-nowrap",
        style.className,
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", style.dotClassName, status === "running" && "animate-pulse")} />
      {label ?? style.label}
    </span>
  );
}
