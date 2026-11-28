"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setDefaultVoiceAction } from "@/server/actions/settings";
import { ReadOnlyNote, SettingsSection } from "./section";

export type VoiceOption = { provider: string; id: string; name: string; language?: string };

const SILENT = "none::none";
const DEFAULT = "__default";

export function VoiceSection({
  current,
  voices,
  builtInDefault,
  canManage,
  workersOnline,
}: {
  current: { provider: string; voiceId: string } | null;
  voices: VoiceOption[];
  builtInDefault: { provider: string; voiceId: string };
  canManage: boolean;
  workersOnline: boolean;
}) {
  const router = useRouter();
  const initial = !current ? DEFAULT : current.provider === "none" ? SILENT : `${current.provider}::${current.voiceId}`;
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();

  const known = new Set(voices.map((v) => `${v.provider}::${v.id}`));
  const items = [
    { value: DEFAULT, label: `App default (${builtInDefault.provider} / ${builtInDefault.voiceId})` },
    { value: SILENT, label: "No voice (silent)" },
    ...voices.map((v) => ({ value: `${v.provider}::${v.id}`, label: `${v.name} · ${v.provider}` })),
    ...(initial !== DEFAULT && initial !== SILENT && !known.has(initial)
      ? [{ value: initial, label: `${current!.voiceId} · ${current!.provider} (not offered by a worker now)` }]
      : []),
  ];
  const providers = [...new Set(voices.map((v) => v.provider))];

  function save() {
    startTransition(async () => {
      let input: { provider: string; voiceId: string } | null = null;
      if (value === SILENT) input = { provider: "none", voiceId: "none" };
      else if (value !== DEFAULT) {
        const [provider, ...rest] = value.split("::");
        input = { provider: provider!, voiceId: rest.join("::") };
      }
      const res = await setDefaultVoiceAction(input);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Default voice saved");
        router.refresh();
      }
    });
  }

  return (
    <SettingsSection id="voice" title="Voice" description="The voice new scripts use unless a video picks its own. Silent videos skip the Audio stage's voice jobs.">
      <div className="flex flex-col gap-3">
        <Field>
          <FieldLabel>Workspace default</FieldLabel>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select items={items} value={value} onValueChange={(v) => setValue((v as string) ?? DEFAULT)} disabled={!canManage}>
              <SelectTrigger className="w-full sm:w-96" aria-label="Default voice">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  <SelectItem value={DEFAULT}>{items[0]!.label}</SelectItem>
                  <SelectItem value={SILENT}>No voice (silent)</SelectItem>
                </SelectGroup>
                {providers.map((p) => (
                  <SelectGroup key={p}>
                    <SelectLabel>{p}</SelectLabel>
                    {voices
                      .filter((v) => v.provider === p)
                      .map((v) => (
                        <SelectItem key={`${p}::${v.id}`} value={`${p}::${v.id}`}>
                          {v.name}
                          {v.language ? <span className="text-muted-foreground"> · {v.language}</span> : null}
                        </SelectItem>
                      ))}
                  </SelectGroup>
                ))}
                {items.length > 2 + voices.length ? (
                  <SelectGroup>
                    <SelectLabel>Current</SelectLabel>
                    <SelectItem value={initial}>{items[items.length - 1]!.label}</SelectItem>
                  </SelectGroup>
                ) : null}
              </SelectContent>
            </Select>
            {canManage ? (
              <Button onClick={save} disabled={pending || value === initial}>
                {pending ? "Saving…" : "Save"}
              </Button>
            ) : null}
          </div>
          <FieldDescription>
            {voices.length === 0
              ? workersOnline
                ? "The online worker reports no voices. Check its voice server."
                : "Voices are listed by online workers. Start your PC worker to choose one."
              : "Listed from the voices your online workers report."}
          </FieldDescription>
        </Field>
        {!canManage ? <ReadOnlyNote /> : null}
      </div>
    </SettingsSection>
  );
}
