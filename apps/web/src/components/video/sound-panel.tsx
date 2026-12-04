"use client";

// The video's voice and Claude's sound recommendation (docs/PRODUCT.md
// "Sound"): the voice picker lists the voices the workspace's workers report;
// music and effects are recommendations with a reason each, confirmed at the
// Script stop. setVoice in core/pipeline.ts holds the rules.

import { useState } from "react";
import { MicIcon, MicOffIcon, MusicIcon, SparklesIcon, WandIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { setVoiceAction } from "@/server/actions/video";
import { Section, TimeAgo } from "./bits";
import { useVideo } from "./video-context";

const DEFAULT = "__default";
const NONE = "__none";
const key = (v: { provider: string; voiceId?: string; id?: string }) => `${v.provider}/${v.voiceId ?? v.id}`;

/** Choose the video's voice: the style's default, a voice a worker reports, or no narration. */
export function VoicePicker({ compact = false }: { compact?: boolean }) {
  const { data, videoId, run, archived } = useVideo();
  const explicit = data.video.voice as { provider?: string; voiceId?: string } | null;
  const current = !explicit?.provider ? DEFAULT : explicit.provider === "none" ? NONE : key(explicit as { provider: string; voiceId: string });
  const [value, setValue] = useState(current);
  const [base, setBase] = useState(current);
  const [saving, setSaving] = useState(false);
  if (base !== current) {
    setBase(current);
    setValue(current);
  }

  const narration = data.style?.sound.narration ?? null;
  const items = [
    { value: DEFAULT, label: narration ? `Style default (${key(narration.voice)})` : "Style default (no narration)" },
    ...data.voices.map((v) => ({ value: key(v), label: `${v.name} · ${key(v)}${v.online ? "" : " (worker offline)"}` })),
    ...(current !== DEFAULT && current !== NONE && !data.voices.some((v) => key(v) === current) ? [{ value: current, label: `${current} (no worker reports it)` }] : []),
    { value: NONE, label: "No narration" },
  ];

  async function save() {
    setSaving(true);
    const voice = value === DEFAULT ? null : value === NONE ? ("none" as const) : (() => {
      const [provider, ...rest] = value.split("/");
      return { provider: provider!, voiceId: rest.join("/") };
    })();
    await run(() => setVoiceAction(videoId, voice), { success: "Voice changed. Clips in another voice are now out of date." });
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select items={items} value={value} onValueChange={(v) => v && setValue(String(v))} disabled={archived}>
          <SelectTrigger className={compact ? "w-full sm:w-80" : "w-full sm:w-96"} aria-label="Voice for this video">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" onClick={save} disabled={value === current || saving || archived}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Change voice
        </Button>
      </div>
      {data.voices.length === 0 ? (
        <p className="text-xs text-muted-foreground">No worker has reported its voices yet. Start a worker to choose from its voices.</p>
      ) : null}
    </div>
  );
}

/** Script: the recommended voice, music and effects with their reasons. */
export function SoundPanel() {
  const { data } = useVideo();
  const sound = data.sound;
  const style = data.style;
  const voice = data.voice as { provider: string; voiceId: string } | null;
  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <SparklesIcon className="size-4 text-muted-foreground" />
          Voice, music and effects
        </span>
      }
      description={
        sound?.recommendedBy
          ? <>Recommended at Script{sound.recommendedBy.actorKind === "claude" ? " by Claude" : ""} <TimeAgo iso={sound.recommendedBy.at} />. Confirmed or changed at the Script stop.</>
          : "Claude recommends these with the script, each with a reason. Until then the style's defaults apply."
      }
      actions={sound?.confirmedBy ? <span className="text-xs text-emerald-700 dark:text-emerald-300">Confirmed <TimeAgo iso={sound.confirmedBy.at} /></span> : null}
    >
      <div className="flex flex-col gap-4">
        <Row icon={data.silent ? <MicOffIcon /> : <MicIcon />} title="Voice">
          <p className="text-sm">
            {data.silent ? "No narration: the Voice step is skipped." : voice ? <span className="font-mono text-xs">{voice.provider}/{voice.voiceId}</span> : "The style's default."}
          </p>
          <Reason text={sound?.voiceReason ?? null} />
          <div className="mt-1">
            <VoicePicker compact />
          </div>
        </Row>
        <Row icon={<MusicIcon />} title="Music">
          {sound?.music ? (
            <>
              <Pick tags={sound.music.tags} description={sound.music.description} name={sound.music.name} library={sound.music.library} recipe={sound.music.assetKind === "sound_recipe"} />
              <Reason text={sound.music.reason} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              None recommended yet{style?.sound.musicTags.length ? `; the style's tags apply: ${style.sound.musicTags.join(", ")}` : ""}.
            </p>
          )}
        </Row>
        <Row icon={<WandIcon />} title="Effects">
          {sound?.effects.length ? (
            <ul className="flex flex-col gap-2">
              {sound.effects.map((e, i) => (
                <li key={i}>
                  <Pick tags={e.tags} description={e.description} name={e.name} library={e.library} recipe={e.assetKind === "sound_recipe"} />
                  <Reason text={e.reason} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              None recommended yet{style?.sound.effectTags.length ? `; the style's tags apply: ${style.sound.effectTags.join(", ")}` : ""}.
            </p>
          )}
        </Row>
      </div>
    </Section>
  );
}

function Row({ icon, title, children }: { icon: React.ReactElement; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function Pick({ tags, description, name, library, recipe }: { tags?: string[]; description?: string; name?: string; library?: string; recipe?: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-sm">
      {name ? (
        <span className="font-medium">
          {name}
          <span className="ml-1 text-xs font-normal text-muted-foreground">{library ? "from the Library" : recipe ? "sound recipe" : "this video's own"}</span>
        </span>
      ) : null}
      {tags?.map((t) => (
        <span key={t} className="rounded-md bg-secondary px-1.5 py-px text-xs">
          {t}
        </span>
      ))}
      {description ? <span>{description}</span> : null}
    </p>
  );
}

function Reason({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="text-xs text-muted-foreground">Why: {text}</p>;
}
