"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HandIcon, PlusIcon, SearchIcon, WifiOffIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import type { Step } from "@studio/contracts";
import { Kanban, KanbanBoard, KanbanColumn, KanbanItem, KanbanOverlay } from "@/components/ui/kanban";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NewVideoDialog } from "@/components/shell/new-video-dialog";
import { cn } from "@/lib/utils";
import { moveVideoAction, reorderVideoAction } from "@/server/actions/board";
import type { BoardCard, BoardView } from "@/server/core/views";
import { BoardCardBody, type CardMember } from "./board-card";

type Columns = Record<string, BoardCard[]>;

const QUERY_KEY = ["board"] as const;
/** Steps whose work runs on a worker. */
const WORKER_STEPS = new Set<string>(["voice", "preview", "render"]);
const ALL = "__all";
const UNASSIGNED = "__none";

async function fetchBoard(): Promise<BoardView> {
  const res = await fetch("/api/board", { cache: "no-store" });
  if (!res.ok) throw new Error(`Board request failed (${res.status})`);
  return res.json();
}

function group(view: BoardView, keep: (c: BoardCard) => boolean): Columns {
  const cols: Columns = Object.fromEntries(view.steps.map((s) => [s.id, [] as BoardCard[]]));
  for (const c of view.cards) if (keep(c)) (cols[c.step] ??= []).push(c);
  for (const id of Object.keys(cols)) cols[id]!.sort((a, b) => a.position - b.position || b.number - a.number);
  return cols;
}

/** A position between the card's new neighbours, so only the moved card is written. */
function positionAt(list: BoardCard[], index: number): number {
  const prev = list[index - 1]?.position;
  const next = list[index + 1]?.position;
  if (prev !== undefined && next !== undefined) return (prev + next) / 2;
  if (prev !== undefined) return prev + 1;
  if (next !== undefined) return next - 1;
  return list[index]?.position ?? 0;
}

function locate(cols: Columns, id: string): { column: string; index: number } | null {
  for (const [column, items] of Object.entries(cols)) {
    const index = items.findIndex((c) => c.id === id);
    if (index !== -1) return { column, index };
  }
  return null;
}

export function Board({ initial }: { initial: BoardView }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [dragColumns, setDragColumns] = useState<Columns | null>(null);
  const [busy, setBusy] = useState(0);
  const dragRef = useRef<{ id: string; from: { column: string; index: number }; snapshot: BoardView } | null>(null);
  const latestColumns = useRef<Columns | null>(null);

  const [search, setSearch] = useState("");
  const [styleFilter, setStyleFilter] = useState<string>(ALL);
  const [assigneeFilter, setAssigneeFilter] = useState<string>(ALL);

  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchBoard,
    initialData: initial,
    // Polling pauses while a card is in the air or a move is being saved.
    refetchInterval: dragColumns || busy > 0 ? false : 4_000,
  });
  const view = data ?? initial;

  const styleNames = useMemo(() => new Map(view.styles.map((f) => [f.id, f.name])), [view.styles]);
  const members = useMemo(() => new Map<string, CardMember>(view.members.map((m) => [m.userId, m])), [view.members]);
  const usedStyles = useMemo(() => {
    const ids = new Set(view.cards.map((c) => c.styleId));
    for (const f of view.styles) ids.add(f.id);
    return [...ids].map((id) => ({ id, name: styleNames.get(id) ?? id }));
  }, [view.cards, view.styles, styleNames]);

  const q = search.trim().toLowerCase();
  const filtering = q !== "" || styleFilter !== ALL || assigneeFilter !== ALL;
  const keep = useCallback(
    (c: BoardCard) =>
      (!q || c.title.toLowerCase().includes(q) || `#${c.number}` === q || String(c.number) === q) &&
      (styleFilter === ALL || c.styleId === styleFilter) &&
      (assigneeFilter === ALL || (assigneeFilter === UNASSIGNED ? !c.assigneeId : c.assigneeId === assigneeFilter)),
    [q, styleFilter, assigneeFilter],
  );
  const serverColumns = useMemo(() => group(view, keep), [view, keep]);
  const columns = dragColumns ?? serverColumns;

  const patchCard = useCallback(
    (id: string, patch: Partial<BoardCard>) => {
      queryClient.setQueryData<BoardView>(QUERY_KEY, (old) =>
        old ? { ...old, cards: old.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) } : old,
      );
    },
    [queryClient],
  );

  const finalize = useCallback(async () => {
    const drag = dragRef.current;
    const cols = latestColumns.current;
    dragRef.current = null;
    latestColumns.current = null;
    if (!drag || !cols) {
      setDragColumns(null);
      return;
    }
    const to = locate(cols, drag.id);
    if (!to || (to.column === drag.from.column && to.index === drag.from.index)) {
      setDragColumns(null);
      return;
    }
    const list = cols[to.column]!;
    const position = positionAt(list, to.index);
    const card = list[to.index]!;
    await queryClient.cancelQueries({ queryKey: QUERY_KEY });
    setBusy((n) => n + 1);

    try {
      if (to.column === drag.from.column) {
        patchCard(drag.id, { position });
        setDragColumns(null);
        const res = await reorderVideoAction({ videoId: drag.id, position });
        if (!res.ok) {
          queryClient.setQueryData(QUERY_KEY, drag.snapshot);
          toast.error("Couldn't reorder the video", { description: res.error });
        }
        return;
      }

      // Optimistic move; snap back if a step's check or a stop blocks it.
      patchCard(drag.id, {
        step: to.column as Step,
        position,
        stepStatus: "todo",
        stepEnteredAt: new Date().toISOString(),
      });
      setDragColumns(null);
      const res = await moveVideoAction({ videoId: drag.id, to: to.column as Step, position });
      if (!res.ok) {
        queryClient.setQueryData(QUERY_KEY, drag.snapshot);
        const issues = res.issues ?? [];
        if (issues.some((i) => i.code === "stop.approval")) {
          const at = view.steps.find((s) => s.id === res.blockedAt)?.label ?? res.blockedAt;
          toast.info(`#${card.number} waits at the ${at} stop`, {
            description: issues[0]?.message,
            duration: 9_000,
            action: { label: "Open", onClick: () => router.push(`/videos/${drag.id}?tab=${res.blockedAt ?? ""}`) },
          });
          return;
        }
        toast.error(`#${card.number} stays in ${view.steps.find((s) => s.id === drag.from.column)?.label ?? drag.from.column}`, {
          description: (
            <div className="flex flex-col gap-1">
              <span>{res.error}</span>
              {issues.length ? (
                <ul className="list-disc pl-4">
                  {issues.slice(0, 5).map((i, n) => (
                    <li key={n}>{i.message}</li>
                  ))}
                  {issues.length > 5 ? <li>and {issues.length - 5} more</li> : null}
                </ul>
              ) : null}
            </div>
          ),
          duration: 9_000,
          action: { label: "Open", onClick: () => router.push(`/videos/${drag.id}`) },
        });
      } else if (res.queued > 0) {
        toast.success(`#${card.number} moved`, { description: "Work queued for a worker." });
      }
    } finally {
      setBusy((n) => n - 1);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    }
  }, [patchCard, queryClient, router, view.steps]);

  const totalCards = view.cards.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 lg:px-6">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles or #number"
            className="pl-8"
            aria-label="Search videos"
          />
        </div>
        <Select
          items={[{ value: ALL, label: "All styles" }, ...usedStyles.map((f) => ({ value: f.id, label: f.name }))]}
          value={styleFilter}
          onValueChange={(v) => setStyleFilter((v as string | null) ?? ALL)}
        >
          <SelectTrigger className="w-40" aria-label="Filter by style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectItem value={ALL}>All styles</SelectItem>
            {usedStyles.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={[
            { value: ALL, label: "Anyone" },
            { value: UNASSIGNED, label: "Unassigned" },
            ...view.members.map((m) => ({ value: m.userId, label: m.name })),
          ]}
          value={assigneeFilter}
          onValueChange={(v) => setAssigneeFilter((v as string | null) ?? ALL)}
        >
          <SelectTrigger className="w-40" aria-label="Filter by assignee">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectItem value={ALL}>Anyone</SelectItem>
            <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
            {view.members.map((m) => (
              <SelectItem key={m.userId} value={m.userId}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtering ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setStyleFilter(ALL);
              setAssigneeFilter(ALL);
            }}
          >
            <XIcon data-icon="inline-start" />
            Clear
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          {!view.workerOnline ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Link
                    href="/settings#workers"
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300"
                  />
                }
              >
                <WifiOffIcon className="size-3.5" />
                Worker offline
              </TooltipTrigger>
              <TooltipContent>Voice and render jobs wait until the worker is back.</TooltipContent>
            </Tooltip>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
              Worker online
            </span>
          )}
          <span className="tabular-nums">
            {totalCards} video{totalCards === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <Kanban
        value={columns}
        getItemValue={(c: BoardCard) => c.id}
        onValueChange={(next) => {
          latestColumns.current = next;
          setDragColumns(next);
        }}
        onDragStart={(e) => {
          const id = String(e.active.id);
          const from = locate(columns, id);
          if (!from) return;
          dragRef.current = { id, from, snapshot: view };
          latestColumns.current = columns;
          setDragColumns(columns);
        }}
        onDragEnd={() => {
          // The kanban applies the final in-column reorder after this callback; read it on the next tick.
          setTimeout(() => void finalize(), 0);
        }}
        onDragCancel={() => {
          dragRef.current = null;
          latestColumns.current = null;
          setTimeout(() => setDragColumns(null), 0);
        }}
      >
        <div className="relative min-h-0 flex-1 overflow-x-auto overscroll-x-contain">
          <KanbanBoard className="h-full w-max min-w-full gap-3 px-4 py-4 lg:px-6">
            {view.steps.map((step) => {
              const items = columns[step.id] ?? [];
              const waiting = items.filter((c) => c.waitingAtStop).length;
              return (
                <KanbanColumn
                  key={step.id}
                  value={step.id}
                  className={cn(
                    "flex w-[280px] shrink-0 flex-col rounded-xl border bg-muted/40 dark:bg-muted/20",
                    step.stop && "border-violet-500/25 bg-violet-500/[0.03] dark:bg-violet-400/[0.04]",
                  )}
                >
                  <div className="flex items-center gap-2 px-3 pt-3 pb-2">
                    <h2 className="text-sm font-medium">{step.label}</h2>
                    <span className="rounded-full bg-background px-1.5 text-xs text-muted-foreground tabular-nums ring-1 ring-border">
                      {items.length}
                    </span>
                    {step.stop ? (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 px-1.5 text-[10px] font-medium text-violet-700 dark:text-violet-300" />
                          }
                        >
                          <HandIcon className="size-2.5" />
                          Stop{waiting ? ` · ${waiting} waiting` : ""}
                        </TooltipTrigger>
                        <TooltipContent className="max-w-60">
                          A video waits here until an owner or admin approves it on its page. Moving it on asks for approval.
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                    {WORKER_STEPS.has(step.id) && !view.workerOnline ? (
                      <Tooltip>
                        <TooltipTrigger render={<span className="ml-auto inline-flex text-amber-600 dark:text-amber-400" />}>
                          <WifiOffIcon className="size-3.5" />
                          <span className="sr-only">Worker offline</span>
                        </TooltipTrigger>
                        <TooltipContent>Worker offline: {step.label} work waits until one is back.</TooltipContent>
                      </Tooltip>
                    ) : null}
                  </div>
                  <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
                    {items.map((card) => (
                      <KanbanItem key={card.id} value={card.id} asHandle className="rounded-lg">
                        <BoardCardBody
                          card={card}
                          styleName={styleNames.get(card.styleId) ?? card.styleId}
                          assignee={card.assigneeId ? (members.get(card.assigneeId) ?? null) : null}
                          canApprove={view.canApprove}
                        />
                      </KanbanItem>
                    ))}
                    {items.length === 0 ? (
                      <EmptyColumn step={step.id} filtering={filtering} />
                    ) : null}
                  </div>
                </KanbanColumn>
              );
            })}
          </KanbanBoard>
        </div>
        <KanbanOverlay>
          {({ value, variant }) => {
            if (variant !== "item") return null;
            const card = view.cards.find((c) => c.id === value);
            if (!card) return null;
            return (
              <BoardCardBody
                card={card}
                styleName={styleNames.get(card.styleId) ?? card.styleId}
                assignee={card.assigneeId ? (members.get(card.assigneeId) ?? null) : null}
                canApprove={view.canApprove}
                overlay
              />
            );
          }}
        </KanbanOverlay>
      </Kanban>
    </div>
  );
}

function EmptyColumn({ step, filtering }: { step: string; filtering: boolean }) {
  if (filtering) {
    return <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">No matching videos</p>;
  }
  if (step === "idea") {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-3 py-6 text-center">
        <p className="text-xs text-muted-foreground">Every video starts here as an idea.</p>
        <NewVideoDialog
          trigger={
            <Button variant="outline" size="sm">
              <PlusIcon data-icon="inline-start" />
              New video
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <p className={cn("rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground")}>
      Drop a video here
    </p>
  );
}
