// Styles as the workspace sees them: which are switched on, and the read
// models behind the Styles page and MCP list_styles / get_style.

import { getStyle, listStyles, type StyleDefinition } from "@studio/formats";
import { LANGUAGES, SIZE_LABELS, type Size } from "@studio/video-spec";
import { requireManager, type Ctx, type Role } from "../context";
import { enabledStyleIds } from "./state";
import { InputError } from "./media";

const manages = (role: Role) => role === "owner" || role === "admin";

/** A published style is switched on here when the workspace has no list yet (every published style) or lists it. */
export function isEnabled(style: Pick<StyleDefinition, "id" | "status">, enabled: string[] | null): boolean {
  return style.status === "published" && (!enabled || enabled.includes(style.id));
}

export type StartRule = { ok: true; pilot: boolean } | { ok: false; reason: string };

/**
 * Whether a person may start a new video in a style: a published style that is
 * switched on, by anyone; a draft style (the video is a pilot), only by an
 * owner or admin. The one place this rule lives (createVideo, updateIdea, the
 * new-video form and the Styles page all ask here).
 */
export function startRule(style: Pick<StyleDefinition, "id" | "name" | "status">, enabled: string[] | null, role: Role): StartRule {
  if (style.status === "draft") {
    return manages(role) ? { ok: true, pilot: true } : { ok: false, reason: `${style.name} is a draft style: only an owner or admin can make its pilot videos.` };
  }
  if (!isEnabled(style, enabled)) return { ok: false, reason: `${style.name} is switched off in this workspace. An owner or admin can switch it on on its Styles page.` };
  return { ok: true, pilot: false };
}

/**
 * What to tell this person while no style is published (every style is a
 * draft until the owner approves its pilots and publishes it), else null. The
 * Styles page, the new-video form, list_styles and create_video all say this.
 */
export function stylesWaitingNote(role: Role): string | null {
  const styles = listStyles();
  if (styles.some((s) => s.status === "published")) return null;
  const names = styles.map((s) => s.name);
  const which = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are drafts` : `${names[0] ?? "Every style"} is a draft`;
  const waiting = `No style is published yet: ${which} waiting for the owner to watch their pilot videos and publish them.`;
  return manages(role)
    ? `${waiting} You can make pilot videos in a draft style; everyone can make videos in a style once it is published.`
    : `${waiting} Until then only an owner or admin can make videos (pilots); you can work on the videos already here.`;
}

/** What every list of styles shows. */
export function styleSummary(s: StyleDefinition) {
  return {
    id: s.id,
    version: s.version,
    name: s.name,
    description: s.description,
    status: s.status,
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

/** Every style (latest versions), with whether it is switched on here, whether this person may start a video in it, and how many videos use it. */
export async function stylesView(ctx: Ctx) {
  const [enabled, videos] = await Promise.all([enabledStyleIds(ctx), ctx.repo.videos.list()]);
  return listStyles().map((s) => ({
    ...styleSummary(s),
    enabled: isEnabled(s, enabled),
    canStart: startRule(s, enabled, ctx.role).ok,
    videoCount: videos.filter((v) => v.styleId === s.id).length,
  }));
}

/**
 * What the new-video form offers: the styles this person may start a video in
 * (drafts only for owners and admins, marked as pilots), each with the sizes it
 * draws, the narration languages, and a notice while no style is published.
 */
export async function newVideoOptions(ctx: Ctx) {
  const enabled = await enabledStyleIds(ctx);
  const styles = listStyles().flatMap((s) => {
    const rule = startRule(s, enabled, ctx.role);
    return rule.ok ? [{ id: s.id, name: s.name, description: s.description, status: s.status, pilot: rule.pilot, sizes: styleSummary(s).sizes }] : [];
  });
  return { styles, languages: [...LANGUAGES] as string[], notice: stylesWaitingNote(ctx.role) };
}
export type NewVideoOptions = Awaited<ReturnType<typeof newVideoOptions>>;
export type StylesView = Awaited<ReturnType<typeof stylesView>>;

/** One style for the Styles page: its detail plus the workspace's videos made in it (any version). */
export async function styleView(ctx: Ctx, id: string, version?: number) {
  const s = getStyle(id, version);
  if (!s) return null;
  const [enabled, videos] = await Promise.all([enabledStyleIds(ctx), ctx.repo.videos.listByStyle(s.id)]);
  const rule = startRule(s, enabled, ctx.role);
  return {
    ...styleDetail(s),
    enabled: isEnabled(s, enabled),
    /** This person may start a video in it (and whether that video is a pilot). */
    canStart: rule.ok,
    startBlocked: rule.ok ? null : rule.reason,
    /** This person may switch it on or off for the workspace (owners and admins; published styles only). */
    canSwitch: manages(ctx.role) && s.status === "published",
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

/** Switch one published style on or off for the workspace (owners and admins); the others stay as they are. */
export async function setStyleEnabled(ctx: Ctx, styleId: string, on: boolean) {
  requireManager(ctx);
  const style = getStyle(styleId);
  if (!style) throw new InputError(`There is no style "${styleId}".`);
  if (style.status !== "published") throw new InputError(`${style.name} is a draft style: it is used only by its pilots until it is published.`);
  const published = listStyles().filter((s) => s.status === "published");
  const enabled = await enabledStyleIds(ctx);
  const current = published.filter((s) => isEnabled(s, enabled)).map((s) => s.id);
  const next = on ? [...current, styleId] : current.filter((id) => id !== styleId);
  return setEnabledStyles(ctx, next);
}
