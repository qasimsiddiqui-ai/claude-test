"use client";

import { timeAgo } from "@/lib/format";
import { useNow } from "@/lib/use-now";

/** "5 min. ago", rendered after hydration so server and client agree. */
export function TimeAgo({ iso, prefix, className }: { iso: string | null | undefined; prefix?: string; className?: string }) {
  const now = useNow();
  if (!iso) return <span className={className}>{prefix}never</span>;
  return (
    <time dateTime={iso} className={className} title={now ? new Date(iso).toLocaleString() : undefined} suppressHydrationWarning>
      {prefix}
      {now ? timeAgo(iso, now) : ""}
    </time>
  );
}
