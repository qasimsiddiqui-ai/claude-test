"use client";

// The stop at Script and Preview (ADR-0006): the only approve control in the
// app. Owners and admins see Approve and Send back; everyone else sees who
// must approve. The rules are in core/approvals.ts; this only shows the state
// the server reports and calls its actions.

import { useState } from "react";
import { STEP_LABELS, type Step, type Stop } from "@studio/contracts";
import { CheckCircle2Icon, HandIcon, RotateCcwIcon, SendIcon, ShieldCheckIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { approveStopAction, requestApprovalAction, requestChangesAction } from "@/server/actions/video";
import { IssueList, TimeAgo } from "./bits";
import { useVideo } from "./video-context";

export function StopPanel({ stop, className }: { stop: Stop; className?: string }) {
  const { data, videoId, run, archived, setTab } = useVideo();
  const step = data.steps.find((s) => s.step === stop)!;
  const a = step.approval!;
  const atStop = data.video.step === stop;
  const label = STEP_LABELS[stop];
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sendBack, setSendBack] = useState(false);
  const [issues, setIssues] = useState<Parameters<typeof IssueList>[0]["issues"]>([]);
  const approvers = data.approvers.length ? data.approvers.join(", ") : "an owner or admin";

  async function act(key: string, fn: () => Promise<{ ok: boolean; issues?: typeof issues }>) {
    setBusy(key);
    setIssues([]);
    const r = await fn();
    if (!r.ok && r.issues?.length) setIssues(r.issues);
    setBusy(null);
    return r;
  }

  // Approved and still holding.
  if (a.valid) {
    return (
      <Box tone="ok" className={className} icon={<ShieldCheckIcon />} title={`${label} approved`}>
        <p>
          {a.decidedBy ?? "An owner or admin"} approved it{a.decidedAt ? <> <TimeAgo iso={a.decidedAt} /></> : null}
          {a.decisionNote ? <>: &ldquo;{a.decisionNote}&rdquo;</> : "."}
        </p>
      </Box>
    );
  }

  // Not there yet: say what happens when it arrives.
  if (!atStop) {
    const ahead = data.steps.findIndex((s) => s.step === stop) > data.steps.findIndex((s) => s.current);
    return (
      <Box tone="muted" className={className} icon={<HandIcon />} title={`${label} is a stop`}>
        {ahead ? (
          <p>When the video gets here it waits for {approvers} to approve it, in the web app, before it moves on.</p>
        ) : a.outdated ? (
          <p>It was approved, but the video changed since, so the approval no longer holds. Bring the video back to {label} to approve it again.</p>
        ) : (
          <p>The video is past this stop.</p>
        )}
      </Box>
    );
  }

  const check = step.check;
  const changesAsked = a.decision === "changes_requested";

  return (
    <Box
      tone={changesAsked ? "warn" : "stop"}
      className={className}
      icon={changesAsked ? <RotateCcwIcon /> : <HandIcon />}
      title={changesAsked ? `Sent back at ${label}` : check.ok ? `Waiting for approval at ${label}` : `${label} is a stop`}
    >
      <div className="flex flex-col gap-3">
        {changesAsked ? (
          <p>
            {a.decidedBy ?? "An owner or admin"} sent it back{a.decidedAt ? <> <TimeAgo iso={a.decidedAt} /></> : null}: &ldquo;{a.decisionNote}&rdquo;
            <span className="block text-muted-foreground">Make the changes, then ask for approval again.</span>
          </p>
        ) : null}
        {a.outdated && !changesAsked ? <p>It was approved before, but the video changed since. It needs approving again.</p> : null}
        {!check.ok ? (
          <p className="text-muted-foreground">
            The {label} check must pass before anyone can approve it.{" "}
            <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setTab(stop)}>
              See what is missing
            </button>
            .
          </p>
        ) : a.requested && !changesAsked ? (
          <p>
            {a.requestedBy ?? "Someone"} asked for approval{a.requestedAt ? <> <TimeAgo iso={a.requestedAt} /></> : null}
            {a.requestNote ? <>: &ldquo;{a.requestNote}&rdquo;</> : "."}
          </p>
        ) : null}

        {check.ok && data.canApprove ? (
          <div className="flex flex-col gap-2">
            <Field>
              <FieldLabel htmlFor={`approve-note-${stop}`} className="text-xs">
                Note <span className="font-normal text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Input id={`approve-note-${stop}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Anything the next step should know" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy !== null || archived}
                onClick={() =>
                  act("approve", () =>
                    run(() => approveStopAction(videoId, { stop, note: note.trim() || null }), {
                      success: (r) => (r.step ? `${label} approved. Moved to ${STEP_LABELS[r.step as Step] ?? r.step}${r.queued ? `; ${r.queued} job${r.queued > 1 ? "s" : ""} queued` : ""}.` : `${label} approved.`),
                    }),
                  ).then((r) => r.ok && setNote(""))
                }
              >
                {busy === "approve" ? <Spinner data-icon="inline-start" /> : <CheckCircle2Icon data-icon="inline-start" />}
                Approve
              </Button>
              <Button variant="outline" disabled={busy !== null || archived} onClick={() => setSendBack(true)}>
                <RotateCcwIcon data-icon="inline-start" />
                Send back
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {stop === "script"
                ? "Approving confirms the script with its voice, music and effects, and moves the video on."
                : "Approving confirms the stills and draft, and moves the video on to the final render."}
            </p>
          </div>
        ) : check.ok ? (
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground">
              Only an owner or admin approves a stop, in the web app{data.approvers.length ? ` (here: ${approvers})` : ""}. Claude never approves.
            </p>
            {!a.requested || changesAsked ? (
              <Button
                variant="outline"
                className="self-start"
                disabled={busy !== null || archived}
                onClick={() => act("ask", () => run(() => requestApprovalAction(videoId), { success: "Approval asked for." }))}
              >
                {busy === "ask" ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" />}
                Ask for approval
              </Button>
            ) : null}
          </div>
        ) : null}
        <IssueList issues={issues} />
      </div>

      <SendBackDialog
        open={sendBack}
        onOpenChange={setSendBack}
        label={label}
        busy={busy === "back"}
        onSubmit={async (reason) => {
          const r = await act("back", () => run(() => requestChangesAction(videoId, { stop, note: reason }), { success: `Sent back at ${label}.` }));
          if (r.ok) setSendBack(false);
        }}
      />
    </Box>
  );
}

function SendBackDialog({
  open,
  onOpenChange,
  label,
  busy,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  label: string;
  busy: boolean;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reason.trim()) return;
            await onSubmit(reason.trim());
            setReason("");
          }}
        >
          <DialogHeader>
            <DialogTitle>Send back at {label}</DialogTitle>
            <DialogDescription>Say what should change. Claude reads this with the video; the video stays at {label} until approval is asked again.</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="send-back-reason">Reason</FieldLabel>
            <Textarea id="send-back-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={4000} required autoFocus placeholder="The hook is slow; open on the launch instead." />
            <FieldDescription>Required.</FieldDescription>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !reason.trim()}>
              {busy ? <Spinner data-icon="inline-start" /> : <RotateCcwIcon data-icon="inline-start" />}
              Send back
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TONES = {
  ok: "border-emerald-500/30 bg-emerald-500/5 [&_[data-icon=box]]:text-emerald-600 dark:[&_[data-icon=box]]:text-emerald-400",
  stop: "border-violet-500/35 bg-violet-500/5 [&_[data-icon=box]]:text-violet-600 dark:[&_[data-icon=box]]:text-violet-400",
  warn: "border-amber-500/35 bg-amber-500/5 [&_[data-icon=box]]:text-amber-600 dark:[&_[data-icon=box]]:text-amber-400",
  muted: "border-dashed text-muted-foreground [&_[data-icon=box]]:text-muted-foreground",
} as const;

function Box({ tone, icon, title, className, children }: { tone: keyof typeof TONES; icon: React.ReactElement; title: string; className?: string; children: React.ReactNode }) {
  return (
    <section role="status" aria-label={title} className={cn("rounded-lg border px-3 py-3 text-sm", TONES[tone], className)}>
      <div className="flex gap-2.5">
        <span data-icon="box" className="mt-0.5 shrink-0 [&_svg]:size-4" aria-hidden>
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="font-medium text-foreground">{title}</h3>
          {children}
        </div>
      </div>
    </section>
  );
}
