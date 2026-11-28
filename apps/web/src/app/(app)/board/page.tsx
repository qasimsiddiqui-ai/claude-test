import type { Metadata } from "next";
import { Board } from "@/components/board/board";
import { requirePageCtx } from "@/server/context";
import { boardView } from "@/server/core/views";

export const metadata: Metadata = { title: "Board" };

export default async function BoardPage() {
  const ctx = await requirePageCtx();
  const view = await boardView(ctx);
  return <Board initial={view} />;
}
