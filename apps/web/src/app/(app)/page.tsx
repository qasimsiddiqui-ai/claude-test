import type { Metadata } from "next";
import { Overview } from "@/components/overview/overview";
import { requirePageCtx } from "@/server/context";
import { enabledFormats } from "@/server/core/pipeline";
import { overviewView } from "@/server/core/views";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage() {
  const ctx = await requirePageCtx();
  const [view, formats] = await Promise.all([overviewView(ctx), enabledFormats(ctx)]);
  return <Overview initial={view} formats={formats.map((f) => ({ id: f.id, name: f.name, description: f.description }))} />;
}
