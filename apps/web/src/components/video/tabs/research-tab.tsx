"use client";

import { useState } from "react";
import Link from "next/link";
import { BotIcon, ExternalLinkIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { saveResearchAction } from "@/server/actions/video";
import { Section } from "../bits";
import { Markdown } from "../markdown";
import { StageCheck } from "../stage-check";
import { useVideo } from "../video-context";

type Row = { key: string; fact: string; url: string; title: string; publisher: string; publishedAt: string };

let rowSeq = 0;
const blankRow = (): Row => ({ key: `new-${++rowSeq}`, fact: "", url: "", title: "", publisher: "", publishedAt: "" });

function validLink(u: string) {
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:";
  } catch {
    return false;
  }
}

export function ResearchTab() {
  const { data, videoId, run } = useVideo();
  const serverKey = JSON.stringify([data.video.brief ?? "", data.video.briefReady, data.sources]);
  const fromServer = () => ({
    brief: data.video.brief ?? "",
    ready: Boolean(data.video.briefReady),
    rows: data.sources.map((s) => ({
      key: s.id,
      fact: s.fact,
      url: s.url,
      title: s.title ?? "",
      publisher: s.publisher ?? "",
      publishedAt: s.publishedAt ?? "",
    })),
  });

  const [base, setBase] = useState(serverKey);
  const [draft, setDraft] = useState(fromServer);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<"write" | "preview">(() => (data.video.brief ? "preview" : "write"));
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  if (base !== serverKey) {
    setBase(serverKey);
    if (!dirty) setDraft(fromServer());
  }

  const update = (fn: (d: typeof draft) => typeof draft) => {
    setDraft(fn);
    setDirty(true);
  };
  const setRow = (key: string, patch: Partial<Row>) => update((d) => ({ ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  const rowErrors = (r: Row) => ({ fact: !r.fact.trim(), url: !validLink(r.url.trim()) });
  const invalid = draft.rows.some((r) => {
    const e = rowErrors(r);
    return e.fact || e.url;
  });

  async function save() {
    if (invalid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    const r = await run(
      () =>
        saveResearchAction(videoId, {
          brief: draft.brief,
          ready: draft.ready,
          sources: draft.rows.map((x) => ({ fact: x.fact, url: x.url, title: x.title, publisher: x.publisher, publishedAt: x.publishedAt })),
        }),
      { success: "Research saved." },
    );
    setSaving(false);
    if (r.ok) {
      setDirty(false);
      setShowErrors(false);
    }
  }

  const saveButton = (
    <Button size="sm" onClick={save} disabled={!dirty || saving}>
      {saving ? <Spinner data-icon="inline-start" /> : null}
      Save research
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <StageCheck stage="research" />
      <div className="flex items-start gap-2.5 rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
        <BotIcon className="mt-0.5 size-4 shrink-0" />
        <p>
          Research is usually done by Claude through MCP: ask it to &ldquo;research #{data.video.number}&rdquo; and it saves the brief and its sources
          here.{" "}
          <Link href="/settings#claude" className="text-foreground underline underline-offset-4">
            Connect Claude
          </Link>
        </p>
      </div>

      <Section
        title="Brief"
        description="The story in your own words: what happened, the key numbers, who said what. Markdown is supported."
        actions={
          <>
            <ToggleGroup value={[mode]} onValueChange={(v) => v[0] && setMode(v[0] as "write" | "preview")} variant="outline" size="sm" aria-label="Brief view">
              <ToggleGroupItem value="write">Write</ToggleGroupItem>
              <ToggleGroupItem value="preview">Preview</ToggleGroupItem>
            </ToggleGroup>
          </>
        }
      >
        {mode === "write" ? (
          <Textarea
            value={draft.brief}
            onChange={(e) => update((d) => ({ ...d, brief: e.target.value }))}
            rows={14}
            aria-label="Research brief"
            placeholder={"## What happened\n\n- The key fact, with a number\n- Who is involved\n\n## Why it matters\n\nOne short paragraph."}
            className="min-h-64 font-mono text-[13px] leading-relaxed"
          />
        ) : draft.brief.trim() ? (
          <div className="min-h-32 rounded-lg border bg-background/50 p-4">
            <Markdown source={draft.brief} />
          </div>
        ) : (
          <Empty className="border border-dashed py-8">
            <EmptyHeader>
              <EmptyTitle>No brief yet</EmptyTitle>
              <EmptyDescription>Switch to Write to draft the brief, or ask Claude to research this video.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </Section>

      <Section
        title="Sources"
        description="Every fact in the script needs a source. One row per fact."
        actions={
          <Button size="sm" variant="outline" onClick={() => update((d) => ({ ...d, rows: [...d.rows, blankRow()] }))}>
            <PlusIcon data-icon="inline-start" />
            Add source
          </Button>
        }
      >
        {draft.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sources yet. Add one for each fact the script states.</p>
        ) : (
          <div className="flex flex-col gap-3 md:gap-1.5">
            <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)_104px_32px] gap-2 px-0.5 text-xs font-medium text-muted-foreground md:grid">
              <span>Fact</span>
              <span>Link</span>
              <span>Title</span>
              <span>Publisher</span>
              <span>Date</span>
              <span className="sr-only">Remove</span>
            </div>
            {draft.rows.map((r, i) => {
              const err = showErrors ? rowErrors(r) : { fact: false, url: false };
              return (
                <div
                  key={r.key}
                  className="grid gap-2 rounded-lg border p-2.5 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)_104px_32px] md:items-start md:rounded-none md:border-0 md:p-0"
                >
                  <Textarea
                    value={r.fact}
                    onChange={(e) => setRow(r.key, { fact: e.target.value })}
                    placeholder="The fact, as the script uses it"
                    aria-label={`Source ${i + 1}: fact`}
                    aria-invalid={err.fact}
                    rows={1}
                    className="min-h-8 resize-y py-1.5"
                  />
                  <div className="flex items-center gap-1">
                    <Input
                      value={r.url}
                      onChange={(e) => setRow(r.key, { url: e.target.value })}
                      placeholder="https://"
                      inputMode="url"
                      aria-label={`Source ${i + 1}: link`}
                      aria-invalid={err.url}
                    />
                    {validLink(r.url) ? (
                      <Button variant="ghost" size="icon-sm" nativeButton={false} render={<a href={r.url} target="_blank" rel="noreferrer noopener" />} aria-label="Open link">
                        <ExternalLinkIcon />
                      </Button>
                    ) : null}
                  </div>
                  <Input value={r.title} onChange={(e) => setRow(r.key, { title: e.target.value })} placeholder="Article title" aria-label={`Source ${i + 1}: title`} />
                  <Input value={r.publisher} onChange={(e) => setRow(r.key, { publisher: e.target.value })} placeholder="Publisher" aria-label={`Source ${i + 1}: publisher`} />
                  <Input value={r.publishedAt} onChange={(e) => setRow(r.key, { publishedAt: e.target.value })} placeholder="YYYY-MM-DD" aria-label={`Source ${i + 1}: date`} />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="justify-self-end text-muted-foreground hover:text-destructive"
                    aria-label={`Remove source ${i + 1}`}
                    onClick={() => update((d) => ({ ...d, rows: d.rows.filter((x) => x.key !== r.key) }))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              );
            })}
            {showErrors && invalid ? <p className="text-xs text-destructive">Every row needs a fact and a valid http(s) link.</p> : null}
          </div>
        )}
      </Section>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex items-center gap-2.5">
          <Switch id="brief-ready" checked={draft.ready} onCheckedChange={(c) => update((d) => ({ ...d, ready: Boolean(c) }))} />
          <Label htmlFor="brief-ready" className="flex flex-col items-start gap-0">
            <span>Brief ready</span>
            <span className={cn("text-xs font-normal text-muted-foreground")}>Needed before the video can move to Script.</span>
          </Label>
        </div>
        <div className="flex items-center gap-2">
          {dirty ? <span className="text-xs text-muted-foreground">Unsaved changes</span> : null}
          {dirty ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(fromServer());
                setDirty(false);
                setShowErrors(false);
              }}
            >
              Discard
            </Button>
          ) : null}
          {saveButton}
        </div>
      </div>
    </div>
  );
}
