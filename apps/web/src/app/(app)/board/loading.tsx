import { Skeleton } from "@/components/ui/skeleton";

export default function BoardLoading() {
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-hidden px-4 py-4 lg:px-6" aria-busy="true" aria-label="Loading board">
      <div className="flex gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-8 w-40" />
      </div>
      <div className="flex gap-3">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="flex w-[300px] shrink-0 flex-col gap-2 rounded-xl border bg-muted/40 p-3">
            <Skeleton className="h-4 w-20" />
            {Array.from({ length: 3 - (i % 3) }, (_, j) => (
              <Skeleton key={j} className="h-24 rounded-lg" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
