"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setEnabledFormatsAction } from "@/server/actions/settings";
import { ReadOnlyNote, SettingsSection } from "./section";

export type FormatRow = { id: string; name: string; description: string; version: number; lengthSeconds?: { min: number; max: number } | null };

export function FormatsSection({ formats, enabled, canManage }: { formats: FormatRow[]; enabled: string[]; canManage: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(() => new Set(enabled));
  const [pending, startTransition] = useTransition();

  function toggle(id: string, checked: boolean) {
    const next = new Set(on);
    if (checked) next.add(id);
    else next.delete(id);
    if (next.size === 0) {
      toast.error("Keep at least one format switched on.");
      return;
    }
    const prev = on;
    setOn(next);
    startTransition(async () => {
      const res = await setEnabledFormatsAction([...next]);
      if (!res.ok) {
        setOn(prev);
        toast.error(res.error);
      } else router.refresh();
    });
  }

  return (
    <SettingsSection id="formats" title="Formats" description="Formats offered when creating a video. Existing videos keep their format.">
      <ul className="divide-y rounded-lg border">
        {formats.map((f) => (
          <li key={f.id} className="flex items-start gap-3 px-3 py-3">
            <div className="min-w-0 flex-1">
              <label htmlFor={`format-${f.id}`} className="text-sm font-medium">
                {f.name}
                <span className="ml-2 font-mono text-[11px] font-normal text-muted-foreground">
                  {f.id} v{f.version}
                </span>
              </label>
              <p className="text-xs text-muted-foreground">
                {f.description}
                {f.lengthSeconds ? ` · ${f.lengthSeconds.min}–${f.lengthSeconds.max} s` : ""}
              </p>
            </div>
            <Switch
              id={`format-${f.id}`}
              checked={on.has(f.id)}
              disabled={!canManage || pending}
              onCheckedChange={(c) => toggle(f.id, c)}
            />
          </li>
        ))}
      </ul>
      {!canManage ? <div className="pt-3"><ReadOnlyNote /></div> : null}
    </SettingsSection>
  );
}
