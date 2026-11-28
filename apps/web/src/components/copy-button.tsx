"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label = "Copy", className, size = "icon-sm" }: { value: string; label?: string; className?: string; size?: "icon-sm" | "icon-xs" | "sm" }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  }
  return (
    <Button type="button" variant="ghost" size={size} onClick={copy} className={cn("shrink-0", className)} aria-label={label}>
      {copied ? <CheckIcon /> : <CopyIcon />}
      {size === "sm" ? (copied ? "Copied" : label) : null}
    </Button>
  );
}

/** A monospace value with a copy button, for keys, URLs and commands. */
export function CopyField({ value, multiline = false, className }: { value: string; multiline?: boolean; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-start gap-1 rounded-lg border bg-muted/50 py-1 pr-1 pl-3", className)}>
      <code className={cn("min-w-0 flex-1 py-1 font-mono text-[12.5px] leading-relaxed", multiline ? "break-all whitespace-pre-wrap" : "truncate")}>{value}</code>
      <CopyButton value={value} />
    </div>
  );
}
