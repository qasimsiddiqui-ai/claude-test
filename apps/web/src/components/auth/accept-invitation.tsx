"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { SignOutButton } from "./onboarding-form";

export function AcceptInvitation({ invitationId, organizationId }: { invitationId: string; organizationId: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function accept() {
    setError(null);
    startTransition(async () => {
      const res = await authClient.organization.acceptInvitation({ invitationId });
      if (res.error) {
        setError(res.error.message ?? "This invitation could not be accepted.");
        return;
      }
      const orgId = organizationId ?? (res.data as { member?: { organizationId?: string } } | null)?.member?.organizationId ?? null;
      if (orgId) await authClient.organization.setActive({ organizationId: orgId });
      router.push("/board");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      ) : null}
      <Button size="lg" onClick={accept} disabled={pending}>
        {pending ? "Joining…" : "Accept and open the board"}
      </Button>
      <div className="flex justify-center">
        <SignOutButton />
      </div>
    </div>
  );
}
