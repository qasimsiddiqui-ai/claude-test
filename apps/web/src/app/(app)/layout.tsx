import { systemRepo } from "@studio/db";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { SiteHeader } from "@/components/shell/site-header";
import { requirePageCtx } from "@/server/context";
import { ownerEmails } from "@/server/auth/options";
import { availableStyles } from "@/server/core/state";
import { isOnline } from "@/server/core/jobs";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageCtx();
  const [workspaces, formats, workers] = await Promise.all([
    systemRepo(ctx.db).workspacesForUser(ctx.userId),
    availableStyles(ctx),
    ctx.repo.workers.list(),
  ]);
  const active = workspaces.find((w) => w.id === ctx.workspaceId);
  const canCreateWorkspace = ownerEmails(ctx.env).includes(ctx.user.email.toLowerCase());

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 64)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar
        variant="inset"
        user={{ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: ctx.user.image ?? null }}
        role={ctx.role}
        workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug, logo: w.logo, role: w.role }))}
        activeWorkspaceId={ctx.workspaceId}
        canCreateWorkspace={canCreateWorkspace}
        workerOnline={workers.some(isOnline)}
      />
      <SidebarInset className="min-w-0">
        <SiteHeader
          workspaceName={active?.name ?? "Workspace"}
          formats={formats.map((f) => ({ id: f.id, name: f.name, description: f.description }))}
        />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
