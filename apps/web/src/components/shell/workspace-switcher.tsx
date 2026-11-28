"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { authClient } from "@/lib/auth-client";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";
import type { ShellWorkspace } from "./types";

function WorkspaceMark({ name }: { name: string }) {
  return (
    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground">
      {name.trim()[0]?.toUpperCase() ?? "W"}
    </div>
  );
}

export function WorkspaceSwitcher({
  workspaces,
  activeId,
  canCreate,
}: {
  workspaces: ShellWorkspace[];
  activeId: string;
  canCreate: boolean;
}) {
  const router = useRouter();
  const { isMobile } = useSidebar();
  const [pending, startTransition] = useTransition();
  const [createOpen, setCreateOpen] = useState(false);
  const active = workspaces.find((w) => w.id === activeId) ?? workspaces[0];

  function switchTo(id: string) {
    if (id === activeId) return;
    startTransition(async () => {
      const res = await authClient.organization.setActive({ organizationId: id });
      if (res.error) {
        toast.error(res.error.message ?? "Could not switch workspace.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" className="aria-expanded:bg-sidebar-accent" disabled={pending} />}
          >
            <WorkspaceMark name={active?.name ?? "W"} />
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-semibold">{active?.name ?? "Workspace"}</span>
              <span className="truncate text-xs text-muted-foreground">Shorts Studio</span>
            </div>
            <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-60" align="start" side={isMobile ? "bottom" : "right"} sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">Workspaces</DropdownMenuLabel>
              {workspaces.map((w) => (
                <DropdownMenuItem key={w.id} onClick={() => switchTo(w.id)} className="gap-2 p-2">
                  <div className="flex size-6 items-center justify-center rounded-md border text-xs font-medium">
                    {w.name.trim()[0]?.toUpperCase()}
                  </div>
                  <span className="flex-1 truncate">{w.name}</span>
                  {w.id === activeId ? <CheckIcon className="size-4" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {canCreate ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 p-2" onClick={() => setCreateOpen(true)}>
                  <div className="flex size-6 items-center justify-center rounded-md border bg-transparent">
                    <PlusIcon className="size-4" />
                  </div>
                  <span className="text-muted-foreground">New workspace</span>
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {canCreate ? <CreateWorkspaceDialog open={createOpen} onOpenChange={setCreateOpen} /> : null}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
