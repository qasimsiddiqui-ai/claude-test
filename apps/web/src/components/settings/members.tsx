"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MailPlusIcon, UserMinusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { CopyField } from "@/components/copy-button";
import { TimeAgo } from "@/components/time-ago";
import { initials } from "@/lib/format";
import {
  cancelInvitationAction,
  inviteMemberAction,
  removeMemberAction,
  updateMemberRoleAction,
} from "@/server/actions/settings";
import { Confirm } from "./confirm";
import { ReadOnlyNote, SettingsSection } from "./section";

export type MemberRow = { memberId: string; userId: string; name: string; email: string; image: string | null; role: string };
export type InvitationRow = { id: string; email: string; role: string; expiresAt: string; link: string };

const ROLE_ITEMS = [
  { value: "member", label: "Member" },
  { value: "admin", label: "Admin" },
  { value: "owner", label: "Owner" },
];
const ROLE_HELP: Record<string, string> = {
  member: "Creates and edits videos",
  admin: "Also manages people, workers and settings",
  owner: "Full control, including the workspace itself",
};

function primaryRole(role: string) {
  const roles = role.split(",").map((r) => r.trim());
  return roles.includes("owner") ? "owner" : roles.includes("admin") ? "admin" : "member";
}

export function MembersSection({
  members,
  invitations,
  canManage,
  currentUserId,
}: {
  members: MemberRow[];
  invitations: InvitationRow[];
  canManage: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  function changeRole(m: MemberRow, role: string) {
    startTransition(async () => {
      const res = await updateMemberRoleAction({ memberId: m.memberId, role });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${m.name} is now ${role === "admin" ? "an admin" : `a ${role}`}`);
        router.refresh();
      }
    });
  }

  return (
    <SettingsSection
      id="members"
      title="Members"
      description="People in this workspace see the same board. Members create and edit videos; admins and owners also manage settings."
    >
      <div className="flex flex-col gap-6">
        <ul className="divide-y rounded-lg border">
          {members.map((m) => {
            const role = primaryRole(m.role);
            const isMe = m.userId === currentUserId;
            return (
              <li key={m.memberId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <Avatar className="size-8">
                  {m.image ? <AvatarImage src={m.image} alt="" /> : null}
                  <AvatarFallback>{initials(m.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.name}
                    {isMe ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span> : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                </div>
                {canManage && !isMe ? (
                  <div className="flex items-center gap-1">
                    <Select items={ROLE_ITEMS} value={role} onValueChange={(v) => v && v !== role && changeRole(m, v as string)}>
                      <SelectTrigger size="sm" className="w-28" aria-label={`Role of ${m.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false} align="end">
                        {ROLE_ITEMS.map((r) => (
                          <SelectItem key={r.value} value={r.value}>
                            <span className="flex flex-col">
                              <span>{r.label}</span>
                              <span className="text-xs text-muted-foreground">{ROLE_HELP[r.value]}</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Confirm
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${m.name}`}>
                          <UserMinusIcon />
                        </Button>
                      }
                      title={`Remove ${m.name}?`}
                      description="They lose access to this workspace's board and files. Their videos stay."
                      confirmLabel="Remove"
                      onConfirm={async () => {
                        const res = await removeMemberAction(m.memberId);
                        if (!res.ok) {
                          toast.error(res.error);
                          return;
                        }
                        toast.success(`${m.name} removed`);
                        router.refresh();
                      }}
                    />
                  </div>
                ) : (
                  <Badge variant="outline" className="capitalize">
                    {role}
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>

        {canManage ? <InviteForm /> : <ReadOnlyNote />}

        {invitations.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Separator />
            <h3 className="pt-2 text-sm font-medium">Pending invitations</h3>
            <ul className="divide-y rounded-lg border">
              {invitations.map((inv) => (
                <li key={inv.id} className="flex flex-col gap-2 px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm">{inv.email}</span>
                    <Badge variant="outline" className="capitalize">
                      {inv.role}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      expires <TimeAgo iso={inv.expiresAt} />
                    </span>
                    {canManage ? (
                      <Confirm
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label={`Cancel invitation for ${inv.email}`}>
                            <XIcon />
                          </Button>
                        }
                        title="Cancel this invitation?"
                        description={`The link sent to ${inv.email} stops working.`}
                        confirmLabel="Cancel invitation"
                        onConfirm={async () => {
                          const res = await cancelInvitationAction(inv.id);
                          if (!res.ok) {
                            toast.error(res.error);
                            return;
                          }
                          toast.success("Invitation cancelled");
                          router.refresh();
                        }}
                      />
                    ) : null}
                  </div>
                  {canManage ? <CopyField value={inv.link} /> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </SettingsSection>
  );
}

function InviteForm() {
  const id = useId();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await inviteMemberAction({ email, role });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLink({ email, url: res.link });
      setEmail("");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field className="flex-1">
          <FieldLabel htmlFor={`${id}-email`}>Invite by email</FieldLabel>
          <Input
            id={`${id}-email`}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            required
          />
        </Field>
        <Select items={ROLE_ITEMS.slice(0, 2)} value={role} onValueChange={(v) => setRole((v as string) ?? "member")}>
          <SelectTrigger className="w-full sm:w-32" aria-label="Role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {ROLE_ITEMS.slice(0, 2).map((r) => (
              <SelectItem key={r.value} value={r.value}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" disabled={pending || !email.trim()}>
          <MailPlusIcon data-icon="inline-start" />
          {pending ? "Inviting…" : "Invite"}
        </Button>
      </form>
      {error ? <FieldError>{error}</FieldError> : null}
      {link ? (
        <div className="flex flex-col gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
          <p className="text-sm">
            Send this link to <span className="font-medium">{link.email}</span>. No email is sent automatically. They sign in
            with Google using that address.
          </p>
          <CopyField value={link.url} />
        </div>
      ) : null}
    </div>
  );
}
