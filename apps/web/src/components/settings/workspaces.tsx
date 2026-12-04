"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CreateWorkspaceDialog } from "@/components/shell/create-workspace-dialog";
import { SettingsSection } from "./section";

export function WorkspacesSection({
  workspaces,
  activeId,
}: {
  workspaces: { id: string; name: string; slug: string; role: string }[];
  activeId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection
      id="workspaces"
      title="Workspaces"
      description="Offer the studio to someone else: create a workspace for them, invite them, and attach your worker so their jobs run on your machine."
      action={
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <PlusIcon data-icon="inline-start" />
          New workspace
        </Button>
      }
    >
      <ul className="divide-y rounded-lg border">
        {workspaces.map((w) => (
          <li key={w.id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="flex size-7 items-center justify-center rounded-md border text-xs font-medium">{w.name.trim()[0]?.toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{w.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{w.slug}</p>
            </div>
            {w.id === activeId ? <Badge variant="secondary">Current</Badge> : null}
            <Badge variant="outline" className="capitalize">
              {w.role.split(",")[0]}
            </Badge>
          </li>
        ))}
      </ul>
      <CreateWorkspaceDialog open={open} onOpenChange={setOpen} />
    </SettingsSection>
  );
}
