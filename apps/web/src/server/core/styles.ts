// Styles as the workspace sees them: which are switched on, and the read
// models behind the Styles page and MCP list_styles / get_style.

import { getStyle, listStyles, type StyleDefinition } from "@studio/formats";
import { SIZE_LABELS, type Size } from "@studio/video-spec";
import { requireManager, type Ctx } from "../context";
import { enabledStyleIds } from "./state";
import { InputError } from "./media";

/** What every list of styles shows. */
export function styleSummary(s: StyleDefinition) {
  return {
    id: s.id,
    version: s.version,
    name: s.name,
    description: s.description,
    status: s.status,
    legacy: s.legacy,
    sizes: s.sizes.map((z) => ({ size: z.size, label: SIZE_LABELS[z.size as Size], lengthSeconds: z.lengthSeconds, targetSeconds: z.targetSeconds })),
    narrated: Boolean(s.sound.narration),
    blockCount: s.blocks.length,
  };
}
export type StyleSummary = ReturnType<typeof styleSummary>;

/** Everything about one style version: guide, blocks and fields, sizes, camera moves, sound, example. */
export function styleDetail(s: StyleDefinition) {
  return {
    ...styleSummary(s),
    guide: s.guide,
    blocks: s.blocks,
    cameraMoves: s.cameraMoves,
    sound: {
      narration: s.sound.narration,
      musicTags: s.sound.musicTags,
      effectTags: s.sound.effectTags,
    },
    example: s.example,
  };
}
export type StyleDetail = ReturnType<typeof styleDetail>;

/** Every style (latest versions), with whether it is switched on here and how many videos use it. */
export async function stylesView(ctx: Ctx) {
  const [enabled, videos] = await Promise.all([enabledStyleIds(ctx), ctx.repo.videos.list()]);
  return listStyles().map((s) => ({
    ...styleSummary(s),
    enabled: s.status === "published" && (!enabled || enabled.includes(s.id)),
    videoCount: videos.filter((v) => v.styleId === s.id).length,
  }));
}
export type StylesView = Awaited<ReturnType<typeof stylesView>>;

/** One style for the Styles page: its detail plus the workspace's videos made in it (any version). */
export async function styleView(ctx: Ctx, id: string, version?: number) {
  const s = getStyle(id, version);
  if (!s) return null;
  const [enabled, videos] = await Promise.all([enabledStyleIds(ctx), ctx.repo.videos.listByStyle(s.id)]);
  return {
    ...styleDetail(s),
    enabled: s.status === "published" && (!enabled || enabled.includes(s.id)),
    videos: videos.map((v) => ({
      id: v.id,
      number: v.number,
      title: v.title,
      styleVersion: v.styleVersion,
      size: v.size,
      step: v.step,
      stepStatus: v.stepStatus,
      pilot: v.pilot,
      finishedAt: v.finishedAt?.toISOString() ?? null,
    })),
  };
}
export type StyleView = NonNullable<Awaited<ReturnType<typeof styleView>>>;

/** Switch published styles on for the workspace (owners and admins). */
export async function setEnabledStyles(ctx: Ctx, styleIds: string[]) {
  requireManager(ctx);
  const known = new Set(listStyles().filter((s) => s.status === "published").map((s) => s.id));
  const ids = [...new Set(styleIds)].filter((id) => known.has(id));
  if (ids.length === 0) throw new InputError("Keep at least one style switched on.");
  await ctx.repo.settings.upsert({ enabledStyles: ids });
  await ctx.repo.events.add(ctx.actor, "styles.enabled", { styles: ids });
  return ids;
}
