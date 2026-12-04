import type { Metadata } from "next";
import { headers } from "next/headers";
import { listStyles } from "@studio/formats";
import { systemRepo } from "@studio/db";
import { ConnectClaudeSection } from "@/components/settings/connect-claude";
import { StylesSection } from "@/components/settings/styles";
import { MembersSection, type InvitationRow } from "@/components/settings/members";
import { WorkersSection, type WorkerCaps } from "@/components/settings/workers";
import { WorkspacesSection } from "@/components/settings/workspaces";
import { getAuth } from "@/server/auth";
import { ownerEmails } from "@/server/auth/options";
import { requirePageCtx } from "@/server/context";
import { listWorkers, myWorkers } from "@/server/core/workers";
import { stylesWaitingNote } from "@/server/core/styles";
import { appUrl } from "@/server/env";

export const metadata: Metadata = { title: "Settings" };

const NAV = [
  { id: "members", label: "Members" },
  { id: "workers", label: "Workers" },
  { id: "styles", label: "Styles" },
  { id: "claude", label: "Connect Claude" },
];

function isLive(inv: { status: string; expiresAt: Date | string }) {
  return inv.status === "pending" && new Date(inv.expiresAt).getTime() > Date.now();
}

export default async function SettingsPage() {
  const ctx = await requirePageCtx();
  const canManage = ctx.role === "owner" || ctx.role === "admin";
  const isOwner = ownerEmails(ctx.env).includes(ctx.user.email.toLowerCase());
  const base = appUrl(ctx.env);

  const [members, workers, mine, settings, workspaces, invitations] = await Promise.all([
    ctx.repo.members.list(),
    listWorkers(ctx),
    canManage ? myWorkers(ctx) : Promise.resolve([]),
    ctx.repo.settings.get(),
    systemRepo(ctx.db).workspacesForUser(ctx.userId),
    canManage
      ? getAuth()
          .api.listInvitations({ headers: await headers(), query: { organizationId: ctx.workspaceId } })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const inWorkspace = new Set(workers.map((w) => w.id));
  const pending: InvitationRow[] = invitations
    .filter(isLive)
    .map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: new Date(i.expiresAt).toISOString(), link: `${base}/invite/${i.id}` }));

  const caps = (w: (typeof workers)[number]) => (w.capabilities ?? null) as WorkerCaps;

  const enabled = (settings?.enabledStyles as string[] | null) ?? null;
  const styles = listStyles().filter((s) => s.status === "published");

  const nav = isOwner ? [...NAV, { id: "workspaces", label: "Workspaces" }] : NAV;

  return (
    <div className="flex flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          {canManage ? "Manage people, workers and defaults for this workspace." : "You can view these settings. Owners and admins can change them."}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-20 flex flex-col gap-0.5 text-sm">
            {nav.map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} className="block rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex max-w-3xl min-w-0 flex-col gap-6">
          <MembersSection
            members={members.map((m) => ({ ...m, image: m.image ?? null }))}
            invitations={pending}
            canManage={canManage}
            currentUserId={ctx.userId}
          />
          <WorkersSection
            workers={workers.map((w) => ({
              id: w.id,
              name: w.name,
              online: w.online,
              lastSeenAt: w.lastSeenAt?.toISOString() ?? null,
              mine: w.ownerUserId === ctx.userId,
              capabilities: caps(w),
            }))}
            attachable={mine.filter((w) => !inWorkspace.has(w.id))}
            canManage={canManage}
            appUrl={base}
          />
          <StylesSection
            styles={styles.map((f) => ({ id: f.id, name: f.name, description: f.description, version: f.version, sizes: f.sizes.map((z) => z.size) }))}
            enabled={enabled ?? styles.map((f) => f.id)}
            canManage={canManage}
            waiting={stylesWaitingNote(ctx.role)}
          />
          <ConnectClaudeSection mcpUrl={`${base}/mcp`} />
          {isOwner ? (
            <WorkspacesSection
              workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug, role: w.role }))}
              activeId={ctx.workspaceId}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
