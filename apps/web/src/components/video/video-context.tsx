"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Detail, Issue, PageStatic } from "./types";

type Result = { ok: true } | { ok: false; error: string; issues?: Issue[]; blockedAt?: string };

type VideoCtx = PageStatic & {
  data: Detail;
  isFetching: boolean;
  fetchError: string | null;
  refresh: () => Promise<void>;
  /** Run a server action: toasts errors (unless `quiet`), re-fetches the video afterwards. */
  run: <R extends Result>(fn: () => Promise<R>, opts?: { success?: string | ((r: R & { ok: true }) => string); quiet?: boolean }) => Promise<R>;
  /** Names of actions in flight, for pending states. */
  pending: Set<string>;
  track: <T>(key: string, p: Promise<T>) => Promise<T>;
  /** Switch the page to a tab (used by issue links and the stepper). */
  setTab: (tab: string) => void;
};

const Ctx = createContext<VideoCtx | null>(null);

export function useVideo() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useVideo outside VideoProvider");
  return ctx;
}

const ACTIVE = new Set(["queued", "running"]);

export function hasActiveJob(d: Detail) {
  return d.jobs.some((j) => ACTIVE.has(j.status));
}

export function VideoProvider({
  initial,
  statics,
  setTab,
  children,
}: {
  initial: Detail;
  statics: PageStatic;
  setTab: (tab: string) => void;
  children: React.ReactNode;
}) {
  const qc = useQueryClient();
  const key = useMemo(() => ["video", statics.videoId] as const, [statics.videoId]);
  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Detail> => {
      const res = await fetch(`/api/videos/${encodeURIComponent(statics.videoId)}`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Could not load the video (HTTP ${res.status}).`);
      }
      return res.json();
    },
    initialData: initial,
    refetchInterval: (q) => (q.state.data && hasActiveJob(q.state.data) ? 3_000 : 15_000),
    refetchIntervalInBackground: false,
  });

  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: key });
  }, [qc, key]);

  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const track = useCallback(async <T,>(name: string, p: Promise<T>) => {
    setPending((s) => new Set(s).add(name));
    try {
      return await p;
    } finally {
      setPending((s) => {
        const n = new Set(s);
        n.delete(name);
        return n;
      });
    }
  }, []);

  const run = useCallback(
    async <R extends Result>(fn: () => Promise<R>, opts: { success?: string | ((r: R & { ok: true }) => string); quiet?: boolean } = {}) => {
      let r: R;
      try {
        r = await fn();
      } catch {
        r = { ok: false, error: "Could not reach the server. Check your connection and try again." } as R;
      }
      if (r.ok) {
        const msg = typeof opts.success === "function" ? opts.success(r as R & { ok: true }) : opts.success;
        if (msg) toast.success(msg);
      } else if (!opts.quiet) {
        toast.error(r.error);
      }
      await refresh();
      return r;
    },
    [refresh],
  );

  const value: VideoCtx = {
    ...statics,
    data: query.data,
    isFetching: query.isFetching,
    fetchError: query.error ? query.error.message : null,
    refresh,
    run,
    pending,
    track,
    setTab,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------------------------------------------------------------------------
// Signed media links change on every fetch (new expiry). Keep the first link
// seen for an asset for a few hours so players and images do not reload on
// every poll.

const STABLE_MS = 4 * 60 * 60 * 1000;
const urls = new Map<string, { url: string; at: number }>();

export function stableUrl(assetId: string, url: string): string {
  // Only in the browser: on the server the map would outlive the request.
  if (typeof window === "undefined") return url;
  const now = Date.now();
  const hit = urls.get(assetId);
  if (hit && now - hit.at < STABLE_MS) return hit.url;
  urls.set(assetId, { url, at: now });
  return url;
}
