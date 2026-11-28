"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CreateWorkspaceFields, useWorkspaceForm } from "@/components/shell/create-workspace-form";
import { authClient } from "@/lib/auth-client";
import { createWorkspaceAction } from "@/server/actions/workspace";

export function OnboardingCreate({ firstName }: { firstName: string }) {
  const router = useRouter();
  const form = useWorkspaceForm();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createWorkspaceAction({ name: form.name, slug: form.slug });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push("/board");
      router.refresh();
    });
  }

  return (
    <Card>
      <form onSubmit={submit}>
        <CardHeader>
          <CardTitle className="text-lg">Welcome, {firstName}</CardTitle>
          <CardDescription>Create your first workspace. It holds your board, files, members and PC workers.</CardDescription>
        </CardHeader>
        <CardContent className="py-4">
          <CreateWorkspaceFields form={form} error={error} />
        </CardContent>
        <CardFooter className="flex justify-end gap-2">
          <SignOutButton />
          <Button type="submit" disabled={pending || !form.name.trim()}>
            {pending ? "Creating…" : "Create workspace"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export function SignOutButton({ variant = "ghost" }: { variant?: "ghost" | "outline" }) {
  const router = useRouter();
  return (
    <Button
      type="button"
      variant={variant}
      onClick={async () => {
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      Sign out
    </Button>
  );
}
