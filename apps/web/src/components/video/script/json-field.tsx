"use client";

import { useState } from "react";
import { BracesIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "cn";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Textarea } from "@/components/ui/textarea";
import { pretty } from "./model";

/**
 * A monospace JSON editor for an object (or, with `anyValue`, any JSON value;
 * an empty box then means "not set"). Emits only values that parse (and pass
 * `check`); shows the parse error otherwise. Resets its text when the value
 * changes from outside.
 */
export function JsonField<V = Record<string, unknown>>({
  value,
  onChange,
  check,
  label,
  className,
  rows = 6,
  anyValue = false,
}: {
  value: unknown;
  onChange: (v: V) => void;
  check?: (v: unknown) => string | null;
  label: string;
  className?: string;
  rows?: number;
  anyValue?: boolean;
}) {
  const show = (v: unknown) => (anyValue && v === undefined ? "" : pretty(v ?? {}));
  const key = JSON.stringify(value);
  const [seen, setSeen] = useState(key);
  const [text, setText] = useState(() => show(value));
  const [error, setError] = useState<string | null>(null);

  if (seen !== key) {
    setSeen(key);
    setText(show(value));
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
        className={cn("font-mono text-xs leading-relaxed", anyValue ? "min-h-9" : "min-h-24")}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          let parsed: unknown;
          try {
            parsed = t.trim() ? JSON.parse(t) : anyValue ? undefined : {};
          } catch (err) {
            setError((err as Error).message.replace(/^JSON\.parse: /, ""));
            return;
          }
          if (!anyValue && (!parsed || typeof parsed !== "object" || Array.isArray(parsed))) {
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
          onChange(parsed as V);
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

/** "Advanced (JSON)": a collapsed JsonField for an object, for what a form cannot express. */
export function JsonDisclosure({ hint, ...field }: { hint: string } & Omit<Parameters<typeof JsonField<Record<string, unknown>>>[0], "anyValue">) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border bg-muted/20">
      <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
        {open ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
        <BracesIcon className="size-3.5 text-muted-foreground" />
        Advanced (JSON)
        <span className="truncate font-normal text-muted-foreground">{hint}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-3 pb-3">
          <JsonField {...field} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
