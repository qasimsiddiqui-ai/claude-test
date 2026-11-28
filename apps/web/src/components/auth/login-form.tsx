"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authClient } from "@/lib/auth-client";
import { GoogleIcon } from "./auth-shell";

/**
 * Sign-in card. When the URL carries a signed MCP OAuth request, the auth
 * client attaches it to the sign-in call and the server answers with a
 * redirect back into the authorize flow, which the client follows.
 */
export function LoginForm({
  callbackURL,
  devLogin,
  googleEnabled,
  initialError,
  oauthFlow,
  title = "Sign in",
  description = "Use the Google account your invitation was sent to.",
}: {
  callbackURL: string;
  devLogin: boolean;
  googleEnabled: boolean;
  initialError: string | null;
  oauthFlow: boolean;
  title?: string;
  description?: string;
}) {
  const id = useId();
  const router = useRouter();
  const [error, setError] = useState<string | null>(initialError);
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const errorCallbackURL = `/login?${new URLSearchParams({ callbackURL }).toString()}`;

  function google() {
    setError(null);
    startTransition(async () => {
      const res = await authClient.signIn.social({ provider: "google", callbackURL, errorCallbackURL });
      if (res.error) setError(friendlyError(res.error.message ?? res.error.statusText));
    });
  }

  function emailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res =
        mode === "in"
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ email, password, name: name || email.split("@")[0]! });
      if (res.error) {
        setError(friendlyError(res.error.message ?? res.error.statusText));
        return;
      }
      // In an OAuth flow the server returns a redirect that the client follows on its own.
      const data = res.data as { redirect?: boolean; url?: string } | null;
      if (data?.redirect && data.url) return;
      if (oauthFlow) return;
      router.push(callbackURL);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{oauthFlow ? "Sign in to let Claude connect to your studio." : description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error ? (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        <Button size="lg" variant="outline" className="w-full" onClick={google} disabled={pending || !googleEnabled}>
          <GoogleIcon className="size-4" data-icon="inline-start" />
          Continue with Google
        </Button>
        {!googleEnabled ? (
          <p className="text-center text-xs text-muted-foreground">Google sign-in is not configured on this server.</p>
        ) : null}
        {devLogin ? (
          <>
            <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">Development login</FieldSeparator>
            <Tabs value={mode} onValueChange={(v) => setMode(v as "in" | "up")}>
              <TabsList className="w-full">
                <TabsTrigger value="in">Sign in</TabsTrigger>
                <TabsTrigger value="up">Create account</TabsTrigger>
              </TabsList>
            </Tabs>
            <form onSubmit={emailSubmit}>
              <FieldGroup className="gap-3">
                {mode === "up" ? (
                  <Field>
                    <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
                    <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
                  <Input id={`${id}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
                  <Input
                    id={`${id}-password`}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete={mode === "in" ? "current-password" : "new-password"}
                  />
                </Field>
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending ? "Please wait…" : mode === "in" ? "Sign in with email" : "Create account"}
                </Button>
              </FieldGroup>
            </form>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

const INVITE_ONLY = "This app is invite-only. Ask the owner for an invitation, then sign in with the email it was sent to.";

export function friendlyError(raw: string | null | undefined): string {
  const msg = (raw ?? "").trim();
  const low = msg.toLowerCase();
  if (!msg) return "Sign-in failed. Try again.";
  if (low.includes("invite") || low.includes("unable_to_create_user") || low === "forbidden" || low.includes("signup_disabled")) return INVITE_ONLY;
  if (low.includes("invalid email or password") || low.includes("invalid_email_or_password")) return "Wrong email or password.";
  if (low.includes("access_denied")) return "Google sign-in was cancelled.";
  if (low.includes("user already exists")) return "An account with this email already exists. Sign in instead.";
  if (/^[a-z_]+$/.test(msg)) return `Sign-in failed (${msg.replace(/_/g, " ")}).`;
  return msg;
}
