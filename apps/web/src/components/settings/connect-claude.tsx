"use client";

import { useState, useTransition } from "react";
import { KeyRoundIcon, TerminalIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyField } from "@/components/copy-button";
import { createPersonalKeyAction } from "@/server/actions/settings";
import { SettingsSection } from "./section";

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium tabular-nums">{n}</span>
      <div className="min-w-0 flex-1 text-sm">{children}</div>
    </li>
  );
}

export function ConnectClaudeSection({ mcpUrl }: { mcpUrl: string }) {
  const [key, setKey] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const addCmd = `claude mcp add --transport http shorts-studio ${mcpUrl}`;

  return (
    <SettingsSection
      id="claude"
      title="Connect Claude"
      description="Claude researches and writes scripts through this app's MCP server. It signs in as you and works in your active workspace."
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">MCP server URL</p>
          <CopyField value={mcpUrl} />
        </div>
        <Tabs defaultValue="code">
          <TabsList>
            <TabsTrigger value="code">Claude Code</TabsTrigger>
            <TabsTrigger value="web">claude.ai</TabsTrigger>
            <TabsTrigger value="key">Personal key</TabsTrigger>
          </TabsList>
          <TabsContent value="code" className="pt-3">
            <ol className="flex flex-col gap-3">
              <Step n={1}>
                Add the server:
                <CopyField value={addCmd} multiline className="mt-1.5" />
              </Step>
              <Step n={2}>
                In Claude Code, run <code className="rounded bg-muted px-1 font-mono text-[12.5px]">/mcp</code>, pick{" "}
                <span className="font-medium">shorts-studio</span> and sign in. A browser window opens this app to approve access.
              </Step>
              <Step n={3}>Ask Claude, for example: “Research and script #12”.</Step>
            </ol>
          </TabsContent>
          <TabsContent value="web" className="pt-3">
            <ol className="flex flex-col gap-3">
              <Step n={1}>
                In claude.ai open <span className="font-medium">Customize → Connectors</span> and choose{" "}
                <span className="font-medium">Add custom connector</span>.
              </Step>
              <Step n={2}>
                Name it “Shorts Studio” and paste the URL:
                <CopyField value={mcpUrl} className="mt-1.5" />
              </Step>
              <Step n={3}>Choose Connect and sign in to this app when asked. Then enable the connector in a chat.</Step>
            </ol>
          </TabsContent>
          <TabsContent value="key" className="pt-3">
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                For MCP clients that cannot sign in with OAuth. The key acts as you, expires in a year, and is shown once.
              </p>
              {key ? (
                <>
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
                    <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                    Copy it now. Anyone with this key can act as you in your workspaces.
                  </div>
                  <CopyField value={key} />
                  <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <TerminalIcon className="size-3.5" /> Claude Code with the key
                  </p>
                  <CopyField value={`${addCmd} --header "Authorization: Bearer ${key}"`} multiline />
                </>
              ) : (
                <div>
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await createPersonalKeyAction("personal");
                        if (!res.ok) toast.error(res.error);
                        else setKey(res.key);
                      })
                    }
                  >
                    <KeyRoundIcon data-icon="inline-start" />
                    {pending ? "Creating…" : "Create personal key"}
                  </Button>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </SettingsSection>
  );
}
