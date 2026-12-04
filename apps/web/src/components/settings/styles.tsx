"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setEnabledStylesAction } from "@/server/actions/settings";
import { ReadOnlyNote, SettingsSection } from "./section";

export type StyleRow = { id: string; name: string; description: string; version: number; sizes: string[] };

export function StylesSection({ styles, enabled, canManage, waiting }: { styles: StyleRow[]; enabled: string[]; canManage: boolean; waiting?: string | null }) {
  const router = useRouter();
  const [on, setOn] = useState(() => new Set(enabled));
  const [pending, startTransition] = useTransition();

  function toggle(id: string, checked: boolean) {
    const next = new Set(on);
    if (checked) next.add(id);
    else next.delete(id);
    if (next.size === 0) {
      toast.error("Keep at least one style switched on.");
      return;
    }
    const prev = on;
    setOn(next);
    startTransition(async () => {
      const res = await setEnabledStylesAction([...next]);
      if (!res.ok) {
        setOn(prev);
        toast.error(res.error);
      } else router.refresh();
    });
  }

  return (
    <SettingsSection id="styles" title="Styles" description="Published styles offered when making a video. Existing videos keep their style. Open a style to read it.">
      {styles.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {waiting ?? "No style is published yet."}{" "}
          <Link href="/styles" className="underline underline-offset-2">
            See the styles
          </Link>
          .
        </p>
      ) : null}
      <ul className={styles.length ? "divide-y rounded-lg border" : "hidden"}>
        {styles.map((f) => (
          <li key={f.id} className="flex items-start gap-3 px-3 py-3">
            <div className="min-w-0 flex-1">
              <label htmlFor={`style-${f.id}`} className="text-sm font-medium">
                <Link href={`/styles/${f.id}`} className="hover:underline">
                  {f.name}
                </Link>
                <span className="ml-2 font-mono text-[11px] font-normal text-muted-foreground">
                  {f.id} v{f.version}
                </span>
              </label>
              <p className="text-xs text-muted-foreground">
                {f.description}
                {f.sizes.length ? ` · ${f.sizes.join(", ")}` : ""}
              </p>
            </div>
            <Switch
              id={`style-${f.id}`}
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
