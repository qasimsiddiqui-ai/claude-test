// Styles and voices: how Claude learns to make a video in any style.

import { z } from "zod";
import { anchorsSection, displaySection, getStyle, styleJsonSchema, type Block, type StyleDefinition } from "@studio/formats";
import { KIND_RULES, soundRecipeJsonSchema } from "@studio/assets";
import { UPLOAD_KINDS } from "../../core/assets";
import { styleLibrarySlice } from "../../core/library";
import { styleDetail, styleSummary, stylesWaitingNote } from "../../core/styles";
import { assetLine, soundLine as librarySoundLine } from "./library";
import { workspaceVoices } from "../../core/sound";
import { availableStyles } from "../../core/state";
import { fail, ok } from "../results";
import { READ_ONLY, defineTool, workspaceArg } from "./common";

const range = (r: { min: number; max: number }) => `${r.min}–${r.max}s`;

function sizesLine(s: StyleDefinition) {
  return s.sizes.map((z) => `${z.size} (${range(z.lengthSeconds)}, best ${range(z.targetSeconds)})`).join("; ");
}

function soundLine(s: StyleDefinition) {
  const n = s.sound.narration;
  const voice = n ? `narrated, default voice \`${n.voice.provider}/${n.voice.voiceId}\` at speed ${n.speed}` : "no narration (the Voice step is skipped)";
  return `${voice}; music tags: ${s.sound.musicTags.join(", ") || "none"}; effect tags: ${s.sound.effectTags.join(", ") || "none"}`;
}

export const listStylesTool = defineTool({
  name: "list_styles",
  title: "List styles",
  description:
    "The styles you can make a video in here: id, name, what each is for, draft or published, the sizes it draws with their length ranges, and whether it is narrated. A draft style is used only by its pilot videos, which only an owner or admin can start, until the owner publishes it. Pick one for create_video, then call get_style before writing anything.",
  input: z.object({ workspace: workspaceArg }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const styles = await availableStyles(ctx);
    const waiting = stylesWaitingNote(ctx.role);
    if (styles.length === 0) return ok(waiting ?? "No styles are switched on in this workspace. Ask an owner or admin to switch one on in Settings.", { styles: [], waiting });
    const lines = styles.map(
      (s) =>
        `- \`${s.id}\` v${s.version}: **${s.name}**${s.status === "draft" ? " (draft: pilots only)" : ""}. ${s.description} Sizes: ${sizesLine(s)}. ${s.sound.narration ? "Narrated." : "No narration."}`,
    );
    return ok(`${waiting ? `${waiting}\n\n` : ""}${styles.length} style(s):\n${lines.join("\n")}\n\nCall get_style with an id for its style guide, blocks and fields, camera moves, sound and an example.`, {
      styles: styles.map(styleSummary),
      waiting,
    });
  },
});

const PARTS = ["guide", "blocks", "schema", "example", "assets", "library"] as const;
/** What get_style returns without `parts`: everything but the JSON Schema, which is large (about 190 KB for Paper) and repeats the blocks' fields; validate_script checks against it. */
const DEFAULT_PARTS = PARTS.filter((p) => p !== "schema");

function blockMarkdown(b: Block) {
  const fields = b.fields.map((f) => `  - \`${f.name}\`${f.required ? "" : " (optional)"}: ${f.type}${f.description ? `. ${f.description}` : ""}`);
  const cues = b.cues ? `\n  - line cues: ${b.cues.join(", ")}` : "";
  return `- **${b.type}**: ${b.description ?? ""}\n${fields.join("\n")}${cues}`;
}

export const getStyleTool = defineTool({
  name: "get_style",
  title: "Get style",
  description:
    "Everything needed to make a video in one style: the sizes it draws with their length ranges, its camera moves, its default voice and music and effect tags (and sound recipe), the style guide (markdown: look, pacing, script formula, every block), the blocks (scene types) with their fields, a complete valid example, and for styles that draw objects the parts kit (kinds, palette roles, limits, the asset schema and an example object for upload_asset). Read the guide and the example before writing. The script's JSON Schema (the exact contract validate_script checks) is large: ask for it with parts: [\"schema\"]. Envelope fields (specVersion, format, meta.title, frame size) and scene/line ids are optional in what you send: the server fills them in.",
  input: z.object({
    style: z.string().describe('Style id, e.g. "paper".'),
    version: z.number().int().positive().optional().describe("A specific version; default the latest. Use the video's styleVersion when working on an existing video."),
    parts: z
      .array(z.enum(PARTS))
      .optional()
      .describe(
        "Which long parts to return; default all but `schema` (the script's JSON Schema is large and repeats the blocks' fields: ask for it only when you need the exact contract). `assets` is what upload_asset takes (the kinds, the parts kit with palette roles, limits, the asset JSON Schema and an example object for styles that draw objects, and the sound recipe schema with the style's recipe). `library` is this workspace's Library slice for the style: its promoted assets and the sounds that match its music and effect tags. Sizes, camera moves and sound always come back.",
      ),
    workspace: workspaceArg,
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const s = getStyle(args.style, args.version);
    if (!s) return fail(`Unknown style "${args.style}"${args.version ? ` version ${args.version}` : ""}. Call list_styles for the ids.`);
    const parts = new Set<(typeof PARTS)[number]>(args.parts?.length ? args.parts : DEFAULT_PARTS);
    const out: string[] = [
      `# Style \`${s.id}\` v${s.version}: ${s.name}${s.status === "draft" ? " (draft)" : ""}`,
      s.description,
      `Sizes: ${sizesLine(s)}. A length outside the range is an error; outside "best" a warning.`,
      `Sound: ${soundLine(s)}.`,
      `Camera moves: ${s.cameraMoves.length ? s.cameraMoves.map((m) => `\`${m.id}\` (${m.name}: ${m.description}${m.usedBy?.length ? ` Set in ${m.usedBy.join(", ")}.` : ""})`).join("; ") : "none: scenes move on fixed animations."}`,
    ];
    const detail = styleDetail(s);
    const structured: Record<string, unknown> = {
      id: detail.id,
      version: detail.version,
      name: detail.name,
      description: detail.description,
      status: detail.status,
      sizes: detail.sizes,
      cameraMoves: detail.cameraMoves,
      sound: detail.sound,
    };
    if (parts.has("guide")) {
      out.push(`\n## Style guide\n\n${s.guide.trim()}`);
      structured.guide = s.guide;
      // Narrated styles: what the voice says vs what is shown, and (for styles that cut on words) word anchors.
      if (s.sound.narration) {
        const spoken = [displaySection, ...(s.wordAnchors ? [anchorsSection] : [])].join("\n\n");
        out.push(`\n${spoken}`);
        structured.spokenWords = { display: true, wordAnchors: Boolean(s.wordAnchors), guide: spoken };
      }
    }
    if (parts.has("blocks")) {
      out.push(`\n## Blocks (${s.blocks.length})\n\nEvery scene is one block; \`type\` picks it. Every block also has \`id\`, \`lines\` and optional \`holdSeconds\`${s.wordAnchors ? " and \`start\` (a word anchor)" : ""}.\n\n${s.blocks.map(blockMarkdown).join("\n")}`);
      structured.blocks = s.blocks;
    }
    if (parts.has("schema")) {
      const schema = styleJsonSchema(s.id, s.version);
      out.push(`\n## JSON Schema of the script\n\n\`\`\`json\n${JSON.stringify(schema)}\n\`\`\``);
      structured.schema = schema;
    } else if (parts.has("blocks")) {
      out.push('\nThe JSON Schema of the script is left out (it repeats the blocks\' fields above; validate_script checks against it). Call get_style with parts: ["schema"] for it.');
    }
    if (parts.has("assets")) {
      const kit = s.partsKit;
      const lines: string[] = [kit ? "\n## Assets and the parts kit" : "\n## Assets"];
      const described = new Set((s.assets ?? []).map((a) => a.kind as string));
      for (const a of s.assets ?? []) {
        const how = a.kind === "image" ? "add_image or request_upload (with licence and author)" : `upload_asset kind \`${a.kind}\``;
        lines.push(`${a.kind === "image" ? "Images" : `Kind \`${a.kind}\``} (${how}, ${a.contentType}, at most ${Math.round(a.maxBytes / 1024)} KB): ${a.description}${a.restyle ? ` Restyling: ${a.restyle}` : ""}${a.usedBy?.length ? ` Used by: ${a.usedBy.join(", ")}.` : ""}`);
      }
      for (const k of UPLOAD_KINDS) if (!described.has(k)) lines.push(`upload_asset takes kind \`${k}\` (${KIND_RULES[k].contentTypes.join(", ")}, at most ${Math.round(KIND_RULES[k].maxBytes / 1024)} KB): ${KIND_RULES[k].description}`);
      if (kit) {
        lines.push(`\nPart kinds: ${kit.kinds.map((k) => `\`${k.kind}\` (${k.description})`).join("; ")}.`);
        lines.push(`\nPalette roles (parts name one; the style picks the colours): ${kit.roles.map((r) => `\`${r.role}\` (${r.description})`).join("; ")}.`);
        lines.push(`\nLimits: ${Object.entries(kit.limits).map(([k, v]) => `${k} ${v}`).join(", ")}.`);
      }
      for (const a of s.assets ?? []) {
        if (a.schema) lines.push(`\n### JSON Schema of a \`${a.kind}\` asset\n\n\`\`\`json\n${JSON.stringify(a.schema())}\n\`\`\``);
        if (a.example) lines.push(`\n### Example \`${a.kind}\` asset: ${a.example.name} (the example script uses it as \`asset:${a.example.id}\`)\n\n\`\`\`json\n${JSON.stringify(a.example.value)}\n\`\`\``);
      }
      if (s.effectCues?.length)
        lines.push(
          `\n### Effect cues\n\nThe style places effects at these cues: ${s.effectCues.map((c) => `\`${c}\``).join(", ")}. An effect picked in save_script's sound.effects with a \`ref\` to an audio file and \`cue\` set to one of them plays at every cue of that name instead of the generated effect; the other cues stay generated. Music: a picked audio file (Library or the video's own) replaces the generated music, fitted to the video's length (looped or trimmed, faded) and mixed at the style's loudness; a picked sound recipe is generated instead of the style's.`,
        );
      lines.push(
        `\n### Sound recipe\n\nA video's own music and effects can be a sound recipe (upload_asset kind \`sound_recipe\`), named in save_script's sound. ${s.soundRecipe ? `This style's recipe (its fallback when a video picks nothing; start from it):\n\n\`\`\`json\n${JSON.stringify(s.soundRecipe)}\n\`\`\`` : "This style has no recipe of its own."}\n\nJSON Schema of a recipe:\n\n\`\`\`json\n${JSON.stringify(soundRecipeJsonSchema())}\n\`\`\``,
      );
      out.push(lines.join("\n"));
      structured.uploadKinds = UPLOAD_KINDS.map((k) => ({ kind: k, contentTypes: KIND_RULES[k].contentTypes, maxBytes: KIND_RULES[k].maxBytes, description: KIND_RULES[k].description }));
      structured.soundRecipeSchema = soundRecipeJsonSchema();
      structured.partsKit = kit ?? null;
      structured.assets = (s.assets ?? []).map((a) => ({ kind: a.kind, contentType: a.contentType, maxBytes: a.maxBytes, description: a.description, restyle: a.restyle ?? null, usedBy: a.usedBy ?? [], schema: a.schema?.() ?? null, example: a.example ?? null }));
      structured.palette = s.palette ?? null;
      structured.soundRecipe = s.soundRecipe ?? null;
      structured.effectCues = s.effectCues ?? [];
    }
    if (parts.has("library")) {
      // The Library is per workspace: only when the caller is signed in to one.
      const slice = await Promise.resolve()
        .then(() => session.ctx(args.workspace))
        .then((ctx) => styleLibrarySlice(ctx, s.id))
        .catch(() => null);
      if (slice) {
        out.push(
          `\n## Library slice (this workspace)\n\nAssets promoted from ${s.name} videos (use_library_item takes one into a video):\n${slice.assets.length ? slice.assets.map(assetLine).join("\n") : "None yet."}\n\nSounds matching the style's music and effect tags (name one in save_script's sound as ref "library:<id>"; list_library shows every sound):\n${slice.sounds.length ? slice.sounds.map(librarySoundLine).join("\n") : "None yet."}`,
        );
        structured.library = slice;
      }
    }
    if (parts.has("example")) {
      out.push(`\n## Complete example (valid)\n\n\`\`\`json\n${JSON.stringify(s.example, null, 1)}\n\`\`\``);
      structured.example = s.example;
    }
    out.push(
      "\nAssets in a script are references `asset:<id>` returned by add_image, request_upload or upload_asset. The example's asset ids are placeholders: replace them with your own after adding the images or uploading the objects, or the Assets step will report them as missing.",
    );
    return ok(out.join("\n"), structured);
  },
});

export const listVoicesTool = defineTool({
  name: "list_voices",
  title: "List voices",
  description:
    "The narrator voices installed on this workspace's workers (as their last heartbeat reported), online ones first. At the Script step, recommend one of these with save_script's `sound.voice` and a one-line reason; an owner or admin confirms or changes it at the Script stop.",
  input: z.object({ workspace: workspaceArg }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const voices = await workspaceVoices(ctx);
    if (voices.length === 0) return ok("No worker has reported any voices yet. The style's default voice is used until one does.", { voices: [] });
    const lines = voices.map((v) => `- \`${v.provider}/${v.id}\`: ${v.name}${v.language ? ` (${v.language})` : ""}${v.online ? "" : " · worker offline"}`);
    return ok(`${voices.length} voice(s):\n${lines.join("\n")}`, { voices });
  },
});

export const styleTools = [listStylesTool, getStyleTool, listVoicesTool];
