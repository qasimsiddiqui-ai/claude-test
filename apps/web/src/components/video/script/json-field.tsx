"use client";

import { useState } from "react";
import { cn } from "cn";
import { Textarea } from "@/components/ui/textarea";
import { pretty } from "./model";

/**
 * A monospace JSON editor for an object. Emits only values that parse (and
 * pass `check`); shows the parse error otherwise. Resets its text when the
 * value changes from outside.
 */
export function JsonField({
  value,
  onChange,
  check,
  label,
  className,
  rows = 6,
}: {
  value: unknown;
  onChange: (v: Record<string, unknown>) => void;
  check?: (v: unknown) => string | null;
  label: string;
  className?: string;
  rows?: number;
}) {
  const key = JSON.stringify(value);
  const [seen, setSeen] = useState(key);
  const [text, setText] = useState(() => pretty(value ?? {}));
  const [error, setError] = useState<string | null>(null);

  if (seen !== key) {
    setSeen(key);
    setText(pretty(value ?? {}));
    setError(null);
  }

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Textarea
        value={text}
        spellCheck={false}
        aria-label={label}
        aria-invalid={Boolean(error)}
        rows={rows}
        className="min-h-24 font-mono text-xs leading-relaxed"
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          let parsed: unknown;
          try {
            parsed = t.trim() ? JSON.parse(t) : {};
          } catch (err) {
            setError((err as Error).message.replace(/^JSON\.parse: /, ""));
            return;
          }
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            setError("Must be a JSON object: { … }");
            return;
          }
          const problem = check?.(parsed) ?? null;
          if (problem) {
            setError(problem);
            return;
          }
          setError(null);
          setSeen(JSON.stringify(parsed));
          onChange(parsed as Record<string, unknown>);
        }}
      />
      {error ? (
        <p className="font-mono text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
