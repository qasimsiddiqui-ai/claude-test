import type { Metadata } from "next";
import { Overview } from "@/components/overview/overview";
import { requirePageCtx } from "@/server/context";
import { overviewView } from "@/server/core/views";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage() {
  const ctx = await requirePageCtx();
  const view = await overviewView(ctx);
  return <Overview initial={view} />;
}
