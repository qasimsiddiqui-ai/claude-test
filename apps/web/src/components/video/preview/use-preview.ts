"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { stableUrl, useVideo } from "../video-context";
import { buildPreview, usableClips, voiceChanged, type Preview } from "./model";

type Playable = Extract<Preview, { ok: true }>;

export type PreviewState = {
  /** What the player shows: the spec given, or the last one that parsed. Null until one has. */
  playable: Playable | null;
  /** `playable` is an earlier version because the current spec does not parse. */
  stale: boolean;
  /** Why the current spec cannot be played. */
  error: string | null;
  /** Lines with a voice clip, and all lines, of what is shown. */
  voiced: number;
  lines: number;
  /** Current clips of the spec given (even when it does not parse), by line id. */
  clips: Record<string, { url: string; durationMs: number }>;
};

/**
 * Preview of a spec of this video (the saved one, or an unsaved draft) with
 * its images and the voice clips that still match. Keeps showing the last spec
 * that parsed while the current one does not. Follows the spec as a deferred
 * value, so typing stays responsive.
 */
export function usePreview(spec: unknown): PreviewState {
  const { data } = useVideo();
  const deferred = useDeferredValue(spec);
  const images = useMemo(() => data.images.map((i) => ({ id: i.id, url: stableUrl(i.id, i.url) })), [data.images]);
  const lines = useMemo(
    () => data.lines.map((l) => ({ ...l, clip: l.clip ? { ...l.clip, url: stableUrl(l.clip.id, l.clip.url) } : null })),
    [data.lines],
  );
  const changedVoice = useMemo(() => voiceChanged(data.video.voice, data.video.spec, deferred), [data.video.voice, data.video.spec, deferred]);
  const clips = useMemo(() => usableClips(lines, deferred, { silent: data.silent, voiceChanged: changedVoice }), [lines, deferred, data.silent, changedVoice]);
  const { preview, key } = useMemo(() => {
    const b = buildPreview(deferred, images, clips);
    // Polling re-fetches the video with new objects every few seconds; the key keeps the same preview then.
    return { preview: b, key: b.ok ? JSON.stringify(b.props) : null };
  }, [deferred, images, clips]);

  // Hold on to the last playable version, and to the same object while nothing that matters changed.
  const [last, setLast] = useState<{ key: string; playable: Playable } | null>(null);
  if (preview.ok && key !== last?.key) setLast({ key: key!, playable: preview });
  const playable = preview.ok ? (key === last?.key ? last.playable : preview) : (last?.playable ?? null);

  return {
    playable,
    stale: !preview.ok && playable !== null,
    error: preview.ok ? null : preview.error,
    voiced: playable ? Object.keys(playable.props.audio).length : 0,
    lines: playable ? playable.timeline.scenes.reduce((n, s) => n + s.lines.length, 0) : 0,
    clips,
  };
}
