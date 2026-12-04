"use client";

// Inputs generated from a format's schema (see schema-fields.ts): one form
// engine for every scene type of every format, and for the video settings.

import { useState } from "react";
import { assetIdOf, assetRef } from "@studio/video-spec";
import { ArrowDownIcon, ArrowUpIcon, ImageIcon, ImageOffIcon, ImagePlusIcon, PlusIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { FieldType, SceneField } from "../types";
import { stableUrl, useVideo } from "../video-context";
import { JsonField } from "./json-field";
import { MarkedTextarea } from "./marked-text";
import { isObject, move } from "./model";
import { fieldLabel } from "./schema-fields";

type Values = Record<string, unknown>;

/**
 * Inputs for `fields`, editing the matching keys of `value`. Required fields and
 * fields that are set show as inputs; the other optional ones wait behind
 * "+ field" buttons. Unset optional fields are removed, not stored empty.
 */
export function FieldsForm({ fields, value, onChange, idPrefix }: { fields: SceneField[]; value: Values; onChange: (v: Values) => void; idPrefix: string }) {
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const set = (name: string, v: unknown) => {
    const next = { ...value };
    if (v === undefined) delete next[name];
    else next[name] = v;
    onChange(next);
  };
  const shown = fields.filter((f) => f.required || value[f.name] !== undefined || revealed.has(f.name));
  const more = fields.filter((f) => !shown.includes(f));
  return (
    <div className="flex flex-col gap-2.5">
      {shown.length ? (
        <div className="grid gap-x-3 gap-y-2.5 @lg:grid-cols-2">
          {shown.map((f) => {
            const id = `${idPrefix}-${f.name}`;
            return (
              <FieldRow key={f.name} field={f} id={id} wide={isWide(f.type)}>
                <FieldInput id={id} field={f} type={f.type} value={value[f.name]} onChange={(v) => set(f.name, v)} />
              </FieldRow>
            );
          })}
        </div>
      ) : null}
      {more.length ? (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[11px] text-muted-foreground">Optional:</span>
          {more.map((f) => (
            <Button
              key={f.name}
              variant="outline"
              size="xs"
              className="h-6 border-dashed font-normal text-muted-foreground"
              title={f.description ?? undefined}
              onClick={() => (f.type.kind === "object" ? set(f.name, {}) : f.type.kind === "list" ? set(f.name, [{}]) : setRevealed((r) => new Set(r).add(f.name)))}
            >
              <PlusIcon data-icon="inline-start" />
              {fieldLabel(f.name)}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const isWide = (t: FieldType) =>
  (t.kind === "text" && t.multiline) || t.kind === "object" || t.kind === "list" || t.kind === "texts" || t.kind === "json" || t.kind === "asset";

function FieldRow({ field, id, wide, children }: { field: SceneField; id: string; wide: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", wide && "@lg:col-span-2")}>
      <label htmlFor={id} className="flex items-baseline gap-1.5 text-xs font-medium">
        {fieldLabel(field.name)}
        {field.required ? <span className="text-[10px] font-normal text-destructive">required</span> : null}
      </label>
      {children}
      {field.description && field.type.kind !== "asset" ? <p className="text-[11px] leading-snug text-muted-foreground">{field.description}</p> : null}
    </div>
  );
}

function FieldInput({ id, field, type, value, onChange }: { id: string; field: SceneField; type: FieldType; value: unknown; onChange: (v: unknown) => void }) {
  const placeholder = field.default !== undefined ? String(field.default) : undefined;
  switch (type.kind) {
    case "text": {
      const text = typeof value === "string" ? value : "";
      const set = (t: string) => onChange(t === "" && !field.required ? undefined : t);
      const counter = type.maxLength ? (
        <span className={cn("pointer-events-none absolute top-2 right-2.5 font-mono text-[10px] tabular-nums", text.length > type.maxLength ? "text-destructive" : "text-muted-foreground")}>
          {text.length}/{type.maxLength}
        </span>
      ) : null;
      return (
        <div className="relative">
          {type.multiline ? (
            <MarkedTextarea id={id} value={text} rows={1} placeholder={placeholder} onChange={(e) => set(e.target.value)} className={cn(counter && "pr-14")} />
          ) : (
            <Input id={id} value={text} placeholder={placeholder} onChange={(e) => set(e.target.value)} className={cn(counter && "pr-14")} />
          )}
          {counter}
        </div>
      );
    }
    case "number":
      return (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          value={typeof value === "number" ? value : ""}
          placeholder={placeholder}
          min={type.min ?? undefined}
          max={type.max ?? undefined}
          step={type.integer ? 1 : "any"}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            onChange(e.target.value === "" || Number.isNaN(n) ? undefined : n);
          }}
          className="max-w-40"
        />
      );
    case "boolean": {
      const on = typeof value === "boolean" ? value : field.default === true;
      return (
        <Switch
          id={id}
          checked={on}
          onCheckedChange={(c) => onChange(!field.required && c === (field.default === true) ? undefined : c)}
        />
      );
    }
    case "enum":
      return <EnumSelect id={id} options={type.options} required={field.required} value={typeof value === "string" ? value : null} placeholder={placeholder} onChange={onChange} />;
    case "color": {
      const text = typeof value === "string" ? value : "";
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${fieldLabel(field.name)} colour`}
            value={/^#[0-9a-f]{6}$/i.test(text) ? text : "#000000"}
            onChange={(e) => onChange(e.target.value)}
            className="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
          />
          <Input id={id} value={text} placeholder={placeholder ?? "#rrggbb"} onChange={(e) => onChange(e.target.value || undefined)} className="max-w-32 font-mono" />
        </div>
      );
    }
    case "asset":
      return <AssetPicker id={id} value={typeof value === "string" ? value : null} required={field.required} onChange={onChange} />;
    case "texts":
      return <TextsInput id={id} value={Array.isArray(value) ? value.map(String) : []} max={type.max} onChange={(v) => onChange(v.length || field.required ? v : undefined)} />;
    case "numbers":
      return <NumbersInput id={id} value={Array.isArray(value) ? (value as unknown[]) : undefined} onChange={onChange} />;
    case "object":
      return <ObjectInput id={id} field={field} fields={type.fields} value={value} onChange={onChange} />;
    case "list":
      return <ListInput id={id} field={field} fields={type.fields} max={type.max} value={value} onChange={onChange} />;
    case "json":
      return <JsonField<unknown> label={fieldLabel(field.name)} value={value} anyValue rows={2} onChange={onChange} />;
  }
}

const NONE = "__none__";

function EnumSelect({
  id,
  options,
  required,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  options: string[];
  required: boolean;
  value: string | null;
  placeholder?: string;
  onChange: (v: unknown) => void;
}) {
  const items = [...(required ? [] : [{ value: NONE, label: placeholder ? `Default (${placeholder})` : "Not set" }]), ...options.map((o) => ({ value: o, label: o }))];
  return (
    <Select items={items} value={value ?? (required ? null : NONE)} onValueChange={(v) => onChange(!v || v === NONE ? undefined : String(v))}>
      <SelectTrigger id={id} size="sm" className="w-full max-w-56">
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Picks one of the video's images; stores "asset:<id>". */
function AssetPicker({ id, value, required, onChange }: { id?: string; value: string | null; required: boolean; onChange: (v: string | undefined) => void }) {
  const { data, setTab } = useVideo();
  const [open, setOpen] = useState(false);
  const images = data.images.filter((i) => i.kind === "image");
  const currentId = assetIdOf(value);
  const current = currentId ? images.find((i) => i.id === currentId) : undefined;
  const name = (i: (typeof images)[number]) => i.label || i.filename || i.id;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            id={id}
            type="button"
            className={cn(
              "flex h-14 w-full max-w-sm items-center gap-2.5 rounded-lg border border-input px-1.5 text-left text-sm outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
              currentId && !current && "border-destructive/50",
            )}
          />
        }
      >
        <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
          {current ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={stableUrl(current.id, current.url)} alt="" className="size-full object-cover" />
          ) : currentId ? (
            <ImageOffIcon className="size-4 text-destructive" />
          ) : (
            <ImageIcon className="size-4 text-muted-foreground" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{current ? name(current) : currentId ? "Missing image" : "Choose image"}</span>
          <span className="block truncate font-mono text-[11px] text-muted-foreground">
            {current ? (current.license ? `${current.license} · ${current.author ?? "no author"}` : "No licence yet") : currentId ? value : `${images.length} image${images.length === 1 ? "" : "s"} on this video`}
          </span>
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        {images.length ? (
          <div className="grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto p-0.5" role="listbox" aria-label="Images">
            {images.map((img) => {
              const selected = img.id === currentId;
              return (
                <button
                  key={img.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  title={name(img)}
                  onClick={() => {
                    onChange(assetRef(img.id));
                    setOpen(false);
                  }}
                  className={cn(
                    "group relative aspect-square overflow-hidden rounded-md bg-muted outline-none ring-offset-2 ring-offset-popover focus-visible:ring-2 focus-visible:ring-ring",
                    selected && "ring-2 ring-primary",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stableUrl(img.id, img.url)} alt={name(img)} className="size-full object-cover transition-transform group-hover:scale-105" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 py-0.5 text-[10px] text-white">{name(img)}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="px-1 py-2 text-sm text-muted-foreground">This video has no images yet.</p>
        )}
        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpen(false);
              setTab("assets");
            }}
          >
            <ImagePlusIcon data-icon="inline-start" />
            Add images
          </Button>
          {!required && value ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(undefined);
                setOpen(false);
              }}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function TextsInput({ id, value, max, onChange }: { id: string; value: string[]; max: number | null; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      {value.map((t, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input id={i === 0 ? id : undefined} value={t} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Item ${i + 1}`} />
          <Button variant="ghost" size="icon-xs" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove item ${i + 1}`}>
            <XIcon />
          </Button>
        </div>
      ))}
      <Button variant="ghost" size="xs" className="self-start" disabled={max !== null && value.length >= max} onClick={() => onChange([...value, ""])}>
        <PlusIcon data-icon="inline-start" />
        Add
      </Button>
    </div>
  );
}

/** Comma-separated numbers ("1, 1.08"); emits only when every part is a number. */
function NumbersInput({ id, value, onChange }: { id: string; value: unknown[] | undefined; onChange: (v: unknown) => void }) {
  const shown = value ? value.join(", ") : "";
  const [seen, setSeen] = useState(shown);
  const [text, setText] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setText(shown);
  }
  const bad = text.trim() !== "" && text.split(",").some((p) => p.trim() === "" || Number.isNaN(Number(p)));
  return (
    <Input
      id={id}
      value={text}
      inputMode="decimal"
      aria-invalid={bad}
      placeholder="e.g. 1, 1.08"
      className="max-w-56 font-mono"
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (!t.trim()) return onChange(undefined);
        const parts = t.split(",").map((p) => p.trim());
        if (parts.some((p) => p === "" || Number.isNaN(Number(p)))) return;
        const nums = parts.map(Number);
        setSeen(nums.join(", "));
        onChange(nums);
      }}
    />
  );
}

function ObjectInput({ id, field, fields, value, onChange }: { id: string; field: SceneField; fields: SceneField[]; value: unknown; onChange: (v: unknown) => void }) {
  if (!isObject(value)) {
    return (
      <Button id={id} variant="outline" size="sm" className="self-start" onClick={() => onChange({})}>
        <PlusIcon data-icon="inline-start" />
        Add {fieldLabel(field.name).toLowerCase()}
      </Button>
    );
  }
  return (
    <div className="relative rounded-lg border bg-muted/20 p-2.5">
      {!field.required ? (
        <Button variant="ghost" size="icon-xs" className="absolute top-1.5 right-1.5" onClick={() => onChange(undefined)} aria-label={`Remove ${fieldLabel(field.name).toLowerCase()}`}>
          <XIcon />
        </Button>
      ) : null}
      <FieldsForm fields={fields} value={value} onChange={onChange} idPrefix={id} />
    </div>
  );
}

function ListInput({
  id,
  field,
  fields,
  max,
  value,
  onChange,
}: {
  id: string;
  field: SceneField;
  fields: SceneField[];
  max: number | null;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const rows = Array.isArray(value) ? (value as unknown[]) : [];
  const set = (next: unknown[]) => onChange(next.length || field.required ? next : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((row, i) => (
        <div key={i} className="flex items-start gap-1.5 rounded-lg border bg-muted/20 p-2">
          <span className="mt-1 w-4 shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <FieldsForm fields={fields} value={isObject(row) ? row : {}} onChange={(r) => set(rows.map((x, j) => (j === i ? r : x)))} idPrefix={`${id}-${i}`} />
          </div>
          <div className="flex shrink-0 flex-col">
            <Button variant="ghost" size="icon-xs" disabled={i === 0} onClick={() => set(move(rows, i, i - 1))} aria-label={`Move item ${i + 1} up`}>
              <ArrowUpIcon />
            </Button>
            <Button variant="ghost" size="icon-xs" disabled={i === rows.length - 1} onClick={() => set(move(rows, i, i + 1))} aria-label={`Move item ${i + 1} down`}>
              <ArrowDownIcon />
            </Button>
            <Button variant="ghost" size="icon-xs" onClick={() => set(rows.filter((_, j) => j !== i))} aria-label={`Remove item ${i + 1}`} className="hover:text-destructive">
              <XIcon />
            </Button>
          </div>
        </div>
      ))}
      <Button id={id} variant="ghost" size="xs" className="self-start" disabled={max !== null && rows.length >= max} onClick={() => set([...rows, {}])}>
        <PlusIcon data-icon="inline-start" />
        Add {rows.length ? "another" : "one"}
      </Button>
    </div>
  );
}
