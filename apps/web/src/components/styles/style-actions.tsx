"use client";

// The two controls on a style's page: the workspace switch (owners and admins)
// and "Make a video in this style". Both call server actions; the rules are in
// core/styles.ts.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ClapperboardIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NewVideoDialog } from "@/components/shell/new-video-dialog";
import { setStyleEnabledAction } from "@/server/actions/settings";

export function StyleSwitch({ styleId, name, enabled, canSwitch, reason }: { styleId: string; name: string; enabled: boolean; canSwitch: boolean; reason?: string }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [pending, startTransition] = useTransition();
  const id = `switch-${styleId}`;
  return (
    <div className="flex items-center gap-2.5">
      <Switch
        id={id}
        checked={on}
        disabled={!canSwitch || pending}
        onCheckedChange={(checked) => {
          const prev = on;
          setOn(checked);
          startTransition(async () => {
            const r = await setStyleEnabledAction(styleId, checked);
            if (!r.ok) {
              setOn(prev);
              toast.error(r.error);
              return;
            }
            toast.success(`${name} is switched ${checked ? "on" : "off"} for this workspace.`);
            router.refresh();
          });
        }}
      />
      <label htmlFor={id} className="text-sm">
        <span className="font-medium">{on ? "On" : "Off"} in this workspace</span>
        {reason ? <span className="block text-xs text-muted-foreground">{reason}</span> : null}
      </label>
    </div>
  );
}

export function MakeVideoButton({ styleId, disabledReason }: { styleId: string; disabledReason: string | null }) {
  if (disabledReason) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Button disabled>
          <ClapperboardIcon data-icon="inline-start" />
          Make a video in this style
        </Button>
        <p className="max-w-xs text-xs text-muted-foreground">{disabledReason}</p>
      </div>
    );
  }
  return (
    <NewVideoDialog
      styleId={styleId}
      trigger={
        <Button>
          <ClapperboardIcon data-icon="inline-start" />
          Make a video in this style
        </Button>
      }
    />
  );
}
