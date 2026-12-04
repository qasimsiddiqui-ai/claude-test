"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KanbanSquareIcon, LayoutDashboardIcon, LibraryBigIcon, PaletteIcon, PlugZapIcon, Settings2Icon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { NavUser } from "./nav-user";
import { WorkspaceSwitcher } from "./workspace-switcher";
import type { ShellUser, ShellWorkspace } from "./types";

const NAV = [
  { title: "Overview", href: "/", icon: LayoutDashboardIcon, match: (p: string) => p === "/" },
  { title: "Board", href: "/board", icon: KanbanSquareIcon, match: (p: string) => p.startsWith("/board") || p.startsWith("/videos") },
  { title: "Styles", href: "/styles", icon: PaletteIcon, match: (p: string) => p.startsWith("/styles") },
  { title: "Library", href: "/library", icon: LibraryBigIcon, match: (p: string) => p.startsWith("/library") },
  { title: "Settings", href: "/settings", icon: Settings2Icon, match: (p: string) => p.startsWith("/settings") },
];

export function AppSidebar({
  user,
  role,
  workspaces,
  activeWorkspaceId,
  canCreateWorkspace,
  workerOnline,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: ShellUser;
  role: string;
  workspaces: ShellWorkspace[];
  activeWorkspaceId: string;
  canCreateWorkspace: boolean;
  workerOnline: boolean;
}) {
  const pathname = usePathname();
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <WorkspaceSwitcher workspaces={workspaces} activeId={activeWorkspaceId} canCreate={canCreateWorkspace} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={item.match(pathname)}
                    tooltip={item.title}
                    render={<Link href={item.href} />}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarGroupLabel>Studio</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Connect Claude" render={<Link href="/settings#claude" />}>
                  <PlugZapIcon />
                  <span>Connect Claude</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Worker" render={<Link href="/settings#workers" />}>
                  <span className="relative flex size-4 items-center justify-center" aria-hidden>
                    <span className={workerOnline ? "size-2 rounded-full bg-emerald-500" : "size-2 rounded-full bg-muted-foreground/40"} />
                  </span>
                  <span>{workerOnline ? "Worker online" : "Worker offline"}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} role={role} />
      </SidebarFooter>
    </Sidebar>
  );
}
