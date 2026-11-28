// Formats: how Claude learns to write a valid script for any format.

import { z } from "zod";
import { formatJsonSchema, getFormat } from "@studio/formats";
import { enabledFormats } from "../../core/pipeline";
import { fail, ok } from "../results";
import { READ_ONLY, defineTool, workspaceArg } from "./common";

export const listFormatsTool = defineTool({
  name: "list_formats",
  title: "List formats",
  description:
    "The video formats switched on in this workspace (e.g. news explainer, versus, top-N list): id, name, what each is for and its length range. Pick one for create_video; call get_format before writing a script.",
  input: z.object({ workspace: workspaceArg }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const formats = await enabledFormats(ctx);
    if (formats.length === 0) return ok("No formats are switched on in this workspace. Ask an admin to enable one in Settings.", { formats: [] });
    const lines = formats.map(
      (f) => `- \`${f.id}\` v${f.version}: **${f.name}**. ${f.description} Length ${f.lengthSeconds.min}–${f.lengthSeconds.max}s (best ${f.targetSeconds.min}–${f.targetSeconds.max}s).`,
    );
    return ok(`${formats.length} format(s):\n${lines.join("\n")}\n\nCall get_format with an id for its writing guide, JSON schema and a complete example.`, {
      formats: formats.map((f) => ({ id: f.id, version: f.version, name: f.name, description: f.description, lengthSeconds: f.lengthSeconds, targetSeconds: f.targetSeconds })),
    });
  },
});

const PARTS = ["guide", "schema", "example"] as const;

export const getFormatTool = defineTool({
  name: "get_format",
  title: "Get format",
  description:
    "Everything needed to write a script for one format: the writing guide (markdown: structure, scene types, tone, subtitle and length rules), the JSON Schema of the spec, and a complete valid example. Read the guide and example before writing; the schema is the exact contract validate_script checks. Envelope fields (specVersion, format, meta.title) and scene/line ids are optional in what you send: the server fills them in.",
  input: z.object({
    format: z.string().describe("Format id, e.g. \"news\"."),
    version: z.number().int().positive().optional().describe("A specific version; default the latest. Use the video's formatVersion when editing an existing video."),
    parts: z.array(z.enum(PARTS)).optional().describe("Which parts to return; default all three."),
  }),
  annotations: READ_ONLY,
  async run(args) {
    const f = getFormat(args.format, args.version);
    if (!f) return fail(`Unknown format "${args.format}"${args.version ? ` version ${args.version}` : ""}. Call list_formats for the ids.`);
    const parts = new Set(args.parts?.length ? args.parts : PARTS);
    const out: string[] = [`# Format \`${f.id}\` v${f.version}: ${f.name}`, f.description, `Length: ${f.lengthSeconds.min}–${f.lengthSeconds.max}s (outside is an error); best ${f.targetSeconds.min}–${f.targetSeconds.max}s.`];
    const structured: Record<string, unknown> = { id: f.id, version: f.version, name: f.name, description: f.description, lengthSeconds: f.lengthSeconds, targetSeconds: f.targetSeconds };
    if (parts.has("guide")) {
      out.push(`\n## Writing guide\n\n${f.guide.trim()}`);
      structured.guide = f.guide;
    }
    if (parts.has("schema")) {
      const schema = formatJsonSchema(f.id, f.version);
      out.push(`\n## JSON Schema of the spec\n\n\`\`\`json\n${JSON.stringify(schema)}\n\`\`\``);
      structured.schema = schema;
    }
    if (parts.has("example")) {
      out.push(`\n## Complete example (valid)\n\n\`\`\`json\n${JSON.stringify(f.example, null, 1)}\n\`\`\``);
      structured.example = f.example;
    }
    out.push(
      "\nImages in a script are references `asset:<id>` returned by add_image or request_upload. The example's asset ids are placeholders: replace them with your own after adding the images, or validate_script will report them as missing at the Images stage.",
    );
    return ok(out.join("\n"), structured);
  },
});

export const formatTools = [listFormatsTool, getFormatTool];
