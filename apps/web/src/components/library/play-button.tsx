"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// One player for the whole page: starting a sound stops the one playing.
let current: { audio: HTMLAudioElement; stop: () => void } | null = null;

export function PlayButton({ url, label }: { url: string | null; label: string }) {
  const [playing, setPlaying] = useState(false);
  const mine = useRef<HTMLAudioElement | null>(null);
  // Stop the sound when the button goes away (a tab change, a removed sound).
  useEffect(
    () => () => {
      if (current && current.audio === mine.current) current.stop();
    },
    [],
  );

  function toggle() {
    if (!url) return;
    if (playing && current) {
      current.stop();
      return;
    }
    current?.stop();
    const audio = new Audio(url);
    const stop = () => {
      audio.pause();
      setPlaying(false);
      if (current?.audio === audio) current = null;
    };
    audio.onended = stop;
    audio.onerror = stop;
    current = { audio, stop };
    mine.current = audio;
    setPlaying(true);
    void audio.play().catch(stop);
  }

  return (
    <Button variant={playing ? "default" : "outline"} size="icon-sm" className="shrink-0 rounded-full" onClick={toggle} disabled={!url} aria-label={playing ? `Stop ${label}` : `Play ${label}`} aria-pressed={playing}>
      {playing ? <PauseIcon /> : <PlayIcon />}
    </Button>
  );
}
