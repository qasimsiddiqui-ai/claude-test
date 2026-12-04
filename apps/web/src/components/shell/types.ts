import type { NewVideoOptions } from "@/server/core/styles";

export type ShellUser = { id: string; name: string; email: string; image?: string | null };
export type ShellWorkspace = { id: string; name: string; slug: string; logo?: string | null; role: string };
/** A style offered in the new-video form (core/styles.ts newVideoOptions). */
export type ShellStyle = NewVideoOptions["styles"][number];
export type { NewVideoOptions };
