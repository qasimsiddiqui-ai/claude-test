"use client";

import { useId, useState } from "react";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function useWorkspaceForm() {
  const [name, setName] = useState("");
  const [slug, setSlugRaw] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  return {
    name,
    slug: slugTouched ? slug : slugify(name),
    setName,
    setSlug: (s: string) => {
      setSlugTouched(true);
      setSlugRaw(s);
    },
    reset: () => {
      setName("");
      setSlugRaw("");
      setSlugTouched(false);
    },
  };
}

export function CreateWorkspaceFields({ form, error }: { form: ReturnType<typeof useWorkspaceForm>; error?: string | null }) {
  const id = useId();
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
        <Input
          id={`${id}-name`}
          value={form.name}
          onChange={(e) => form.setName(e.target.value)}
          placeholder="My Studio"
          autoFocus
          required
          maxLength={60}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-slug`}>Slug</FieldLabel>
        <Input
          id={`${id}-slug`}
          value={form.slug}
          onChange={(e) => form.setSlug(e.target.value)}
          placeholder="my-studio"
          className="font-mono text-[13px]"
          required
          maxLength={48}
        />
        <FieldDescription>Lowercase letters, numbers and dashes. Used in links.</FieldDescription>
      </Field>
      {error ? <FieldError>{error}</FieldError> : null}
    </FieldGroup>
  );
}
