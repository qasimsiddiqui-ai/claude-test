"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Allow / Deny: posts the signed authorization request back to Better Auth, then follows its redirect. */
export function ConsentActions({ oauthQuery, clientName }: { oauthQuery: string; clientName: string }) {
  const [pending, setPending] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(accept: boolean) {
    setPending(accept ? "allow" : "deny");
    setError(null);
    try {
      const res = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ accept, oauth_query: oauthQuery }),
      });
      const data = (await res.json().catch(() => null)) as { url?: string; error_description?: string; message?: string } | null;
      if (res.ok && data?.url) {
        window.location.assign(data.url);
        return;
      }
      setError(data?.error_description ?? data?.message ?? `The server answered ${res.status}. Start the connection again from ${clientName}.`);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    }
    setPending(null);
  }

  return (
    <div className="flex w-full flex-col gap-2">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex w-full gap-2">
        <Button variant="outline" size="lg" className="flex-1" disabled={pending !== null} onClick={() => decide(false)}>
          {pending === "deny" && <Spinner />}
          Deny
        </Button>
        <Button size="lg" className="flex-1" disabled={pending !== null} onClick={() => decide(true)}>
          {pending === "allow" && <Spinner />}
          Allow
        </Button>
      </div>
    </div>
  );
}
