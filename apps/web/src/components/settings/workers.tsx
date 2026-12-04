"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CpuIcon, LinkIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CopyField } from "@/components/copy-button";
import { TimeAgo } from "@/components/time-ago";
import { cn } from "@/lib/utils";
import { attachWorkerAction, createWorkerAction, removeWorkerAction } from "@/server/actions/settings";
import { Confirm } from "./confirm";
import { ReadOnlyNote, SettingsSection } from "./section";

export type WorkerCaps = {
  jobTypes?: string[];
  renderers?: { id: string; version: string; styles?: { id: string; versions: number[] }[]; formats?: { id: string; versions: number[] }[] }[];
  voices?: { provider: string; id: string; name: string; language?: string }[];
  host?: string;
} | null;

export type WorkerRow = {
  id: string;
  name: string;
  online: boolean;
  lastSeenAt: string | null;
  mine: boolean;
  capabilities: WorkerCaps;
};

export function WorkersSection({
  workers,
  attachable,
  canManage,
  appUrl,
}: {
  workers: WorkerRow[];
  attachable: { id: string; name: string }[];
  canManage: boolean;
  appUrl: string;
}) {
  const [addOpen, setAddOpen] = useState(false);
  return (
    <SettingsSection
      id="workers"
      title="Workers"
      description="A worker makes voice clips and renders. It runs on any machine and only connects out to the studio; nothing needs to be opened on your network."
      action={
        canManage ? (
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            Add worker
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        {workers.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CpuIcon />
              </EmptyMedia>
              <EmptyTitle>No worker yet</EmptyTitle>
              <EmptyDescription>
                Add one, run it on any machine with the key it gives you, and it shows up here as online.
              </EmptyDescription>
            </EmptyHeader>
            {canManage ? (
              <EmptyContent>
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <PlusIcon data-icon="inline-start" />
                  Add worker
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {workers.map((w) => (
              <WorkerItem key={w.id} worker={w} canManage={canManage} />
            ))}
          </ul>
        )}
        {canManage && attachable.length > 0 ? <AttachWorker attachable={attachable} /> : null}
        {!canManage ? <ReadOnlyNote /> : null}
      </div>
      {canManage ? <AddWorkerDialog open={addOpen} onOpenChange={setAddOpen} appUrl={appUrl} /> : null}
    </SettingsSection>
  );
}

function capsSummary(c: WorkerCaps) {
  if (!c) return null;
  const renderers = (c.renderers ?? []).map((r) => `${r.id} ${r.version}`);
  // Protocol 2 reports `styles`; a worker still on protocol 1 reported `formats`.
  const styles = [...new Set((c.renderers ?? []).flatMap((r) => (r.styles ?? r.formats ?? []).map((f) => f.id)))];
  const voices = c.voices ?? [];
  const providers = [...new Set(voices.map((v) => v.provider))];
  return { renderers, styles, voices, providers, host: c.host, jobTypes: c.jobTypes ?? [] };
}

function WorkerItem({ worker, canManage }: { worker: WorkerRow; canManage: boolean }) {
  const router = useRouter();
  const caps = capsSummary(worker.capabilities);
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex size-8 items-center justify-center rounded-md border bg-muted/50">
          <CpuIcon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{worker.name}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", worker.online ? "bg-emerald-500" : "bg-muted-foreground/40")} />
            {worker.online ? "Online" : "Offline"}
            <span aria-hidden>·</span>
            {worker.lastSeenAt ? <TimeAgo iso={worker.lastSeenAt} prefix="last seen " /> : "never connected"}
            {caps?.host ? (
              <>
                <span aria-hidden>·</span>
                <span className="max-w-full truncate">{caps.host}</span>
              </>
            ) : null}
          </p>
        </div>
        {canManage ? (
          <Confirm
            trigger={
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${worker.name}`}>
                <Trash2Icon />
              </Button>
            }
            title={`Remove ${worker.name}?`}
            description={
              worker.mine
                ? "You own this worker, so it is removed from every workspace and its key stops working."
                : "It stops serving this workspace. Its owner keeps it."
            }
            confirmLabel="Remove worker"
            onConfirm={async () => {
              const res = await removeWorkerAction(worker.id);
              if (!res.ok) {
                toast.error(res.error);
                return;
              }
              toast.success(`${worker.name} removed`);
              router.refresh();
            }}
          />
        ) : null}
      </div>
      {caps ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Jobs</dt>
          <dd className="flex flex-wrap gap-1">
            {caps.jobTypes.length ? caps.jobTypes.map((t) => <Badge key={t} variant="outline" className="font-normal">{t}</Badge>) : "none"}
          </dd>
          <dt className="text-muted-foreground">Renderers</dt>
          <dd>{caps.renderers.join(", ") || "none"}</dd>
          <dt className="text-muted-foreground">Styles</dt>
          <dd>{caps.styles.join(", ") || "none"}</dd>
          <dt className="text-muted-foreground">Voices</dt>
          <dd>
            {caps.voices.length
              ? `${caps.voices.length} (${caps.providers.join(", ")})`
              : "none"}
          </dd>
        </dl>
      ) : (
        <p className="text-xs text-muted-foreground">Capabilities appear after the worker&apos;s first heartbeat.</p>
      )}
    </li>
  );
}

function AttachWorker({ attachable }: { attachable: { id: string; name: string }[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(attachable[0]?.id ?? null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3 sm:flex-row sm:items-center">
      <div className="flex-1">
        <p className="text-sm font-medium">Use one of your workers here</p>
        <p className="text-xs text-muted-foreground">Your PC can serve this workspace too, for example one you set up for someone else.</p>
      </div>
      <div className="flex gap-2">
        <Select
          items={attachable.map((w) => ({ value: w.id, label: w.name }))}
          value={selected}
          onValueChange={(v) => setSelected(v as string | null)}
        >
          <SelectTrigger className="w-44" aria-label="Worker to attach">
            <SelectValue placeholder="Pick a worker" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {attachable.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          disabled={!selected || pending}
          onClick={() =>
            startTransition(async () => {
              const res = await attachWorkerAction(selected!);
              if (!res.ok) toast.error(res.error);
              else {
                toast.success("Worker attached");
                router.refresh();
              }
            })
          }
        >
          <LinkIcon data-icon="inline-start" />
          Attach
        </Button>
      </div>
    </div>
  );
}

function AddWorkerDialog({ open, onOpenChange, appUrl }: { open: boolean; onOpenChange: (o: boolean) => void; appUrl: string }) {
  const id = useId();
  const router = useRouter();
  const [name, setName] = useState("Studio worker");
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close(o: boolean) {
    onOpenChange(o);
    if (!o) {
      setKey(null);
      setError(null);
      setName("Studio worker");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createWorkerAction(name);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setKey(res.key);
      router.refresh();
    });
  }

  const envFile = key ? `STUDIO_URL=${appUrl}\nSTUDIO_API_KEY=${key}\nWORKER_NAME=${name.trim().replace(/\s+/g, "-").toLowerCase()}` : "";
  const oneLiner = key ? `STUDIO_URL=${appUrl} STUDIO_API_KEY=${key} npm run worker` : "";

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-xl">
        {key ? (
          <div className="grid min-w-0 gap-4 *:min-w-0">
            <DialogHeader>
              <DialogTitle>Worker created</DialogTitle>
              <DialogDescription>Copy the key now. It is shown only once; if you lose it, remove the worker and add a new one.</DialogDescription>
            </DialogHeader>
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              Anyone with this key can take jobs and read this workspace&apos;s files. Keep it on the worker&apos;s machine only.
            </div>
            <Field>
              <FieldLabel>API key</FieldLabel>
              <CopyField value={key} />
            </Field>
            <Field>
              <FieldLabel>On the worker&apos;s machine, in the repository</FieldLabel>
              <FieldDescription>
                Put this in <code className="font-mono">apps/worker/.env</code>, then run <code className="font-mono">npm run check -w worker</code> and{" "}
                <code className="font-mono">npm run worker</code>.
              </FieldDescription>
              <CopyField value={envFile} multiline />
            </Field>
            <Field>
              <FieldLabel>Or start it in one line</FieldLabel>
              <CopyField value={oneLiner} multiline />
              <FieldDescription>No GPU yet? Add <code className="font-mono">TTS_PROVIDER=fake</code> to test the whole pipeline.</FieldDescription>
            </Field>
            <DialogFooter>
              <Button onClick={() => close(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Add a worker</DialogTitle>
              <DialogDescription>Creates an API key for the worker program, on whichever machine runs it.</DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} required />
              <FieldDescription>Shown in Settings and on the overview.</FieldDescription>
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !name.trim()}>
                {pending ? "Creating…" : "Create key"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
