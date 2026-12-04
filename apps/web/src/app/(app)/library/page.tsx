import type { Metadata } from "next";
import { LibraryView } from "@/components/library/library-view";
import { requirePageCtx } from "@/server/context";
import { libraryPageView } from "@/server/core/library";

export const metadata: Metadata = { title: "Library" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LibraryPage({ searchParams }: Props) {
  const sp = await searchParams;
  const ctx = await requirePageCtx();
  const data = await libraryPageView(ctx);
  const tab = sp.tab === "assets" ? "assets" : "sounds";
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Library</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">This workspace&apos;s reusable files: sounds for any style, and assets promoted from videos for later videos in their style.</p>
      </div>
      <LibraryView data={data} initialTab={tab} />
    </div>
  );
}
