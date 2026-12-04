// Small display helpers shared by the overview, board and settings.

import { stageLabel } from "./stage-style";

export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0]![0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]![0] ?? "") : "")).toUpperCase();
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });

/** "just now", "5 min. ago", "yesterday", "3 days ago". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });
}

/** Whole days since a date, for "days in step". */
export function daysSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
}

const JOB_LABEL: Record<string, string> = { tts: "Voice", stills: "Stills", render: "Render" };
export function jobLabel(type: string): string {
  return JOB_LABEL[type] ?? type;
}

type EventLike = { type: string; data: unknown; videoNumber?: number | null };

/** One short sentence per event type: "moved #12 from Script to Assets". Subject is added by the caller. */
export function describeEvent(e: EventLike): string {
  const d = (e.data && typeof e.data === "object" ? e.data : {}) as Record<string, unknown>;
  const ref = e.videoNumber != null ? `#${e.videoNumber}` : "a video";
  const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  switch (e.type) {
    case "video.created":
      return `created ${ref}`;
    case "video.updated":
      return `edited the idea of ${ref}`;
    case "video.moved":
      return `moved ${ref} from ${stageLabel(str("from"))} to ${stageLabel(str("to"))}`;
    case "video.move_blocked":
      return d.waitingForApproval
        ? `tried to move ${ref} to ${stageLabel(str("to"))}; it waits at the ${stageLabel(str("at"))} stop`
        : `tried to move ${ref} to ${stageLabel(str("to"))}; ${stageLabel(str("at"))} isn't finished`;
    case "approval.requested":
      return `asked for approval of ${ref} at ${stageLabel(str("step"))}`;
    case "approval.given":
      return `approved ${ref} at ${stageLabel(str("step"))}`;
    case "approval.changes_requested":
      return `sent ${ref} back at ${stageLabel(str("step"))}`;
    case "step_note.saved":
      return `saved a ${stageLabel(str("step"))} step note for ${ref}`;
    case "sound.recommended":
      return `recommended the sound for ${ref}`;
    case "final.updated":
      return `edited the caption of ${ref}`;
    case "styles.enabled":
      return "changed the styles switched on";
    case "video.archived":
      return `archived ${ref}`;
    case "research.saved":
      return `saved research for ${ref}${typeof d.sources === "number" ? ` (${d.sources} sources)` : ""}`;
    case "script.saved":
      return `saved the script for ${ref}`;
    case "voice.changed":
      return `changed the voice of ${ref}`;
    case "comment.added":
      return `commented on ${ref}`;
    case "job.queued":
      return `queued ${jobLabel(str("type")).toLowerCase() || "a job"} for ${ref}`;
    case "job.started":
      return `started ${jobLabel(str("type")).toLowerCase() || "a job"} for ${ref}`;
    case "job.done":
      return `finished ${jobLabel(str("type")).toLowerCase() || "a job"} for ${ref}`;
    case "job.failed":
      return `failed ${jobLabel(str("type")).toLowerCase() || "a job"} for ${ref}`;
    case "job.retrying":
      return `will retry ${jobLabel(str("type")).toLowerCase() || "a job"} for ${ref}`;
    case "job.cancelled":
      return `cancelled a job for ${ref}`;
    case "job.lease_expired":
      return `lost contact during a job for ${ref}`;
    case "worker.created":
      return `added worker ${str("name") || ""}`.trim();
    case "worker.attached":
      return "attached a worker";
    case "worker.removed":
      return "removed a worker";
    default:
      return e.type.replace(/[._]/g, " ");
  }
}

/** Who did it: the person's name (with "via Claude" for MCP), "Worker", or "System". */
export function eventActor(e: { actorKind: string; actorName: string | null }): { name: string; viaClaude: boolean } {
  if (e.actorKind === "worker") return { name: "Worker", viaClaude: false };
  if (e.actorKind === "system") return { name: "System", viaClaude: false };
  return { name: e.actorName ?? "Someone", viaClaude: e.actorKind === "claude" };
}
