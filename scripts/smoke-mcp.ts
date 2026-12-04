// Post-deploy smoke test: drives the MCP endpoint the way Claude does.
//
//   STUDIO_URL=https://studio.example.com STUDIO_MCP_KEY=ss_... npx tsx scripts/smoke-mcp.ts [--assets]
//
// Creates a "Smoke test" Paper video (9:16; a pilot while Paper is a draft, so
// the key must be an owner's or admin's), reads the style, saves research and
// the style's example script without the scenes that need assets, each with a
// step note and the script with a sound recommendation, asks for approval at
// the Script stop and reads it all back. With --assets it uploads the
// example's data table, SVG and photo (upload_asset and request_upload, from
// packages/renderer-remotion/fixtures), saves the whole example and queues
// stills, so a running worker renders them. Create the key in Settings →
// Connect Claude.

import { readFileSync } from "node:fs";
import { getStyle } from "@studio/formats";

const base = (process.env.STUDIO_URL ?? "http://localhost:3000").replace(/\/$/, "");
const key = process.env.STUDIO_MCP_KEY;
if (!key) {
  console.error("Set STUDIO_MCP_KEY (Settings → Connect Claude → Create personal key).");
  process.exit(2);
}
const withAssets = process.argv.includes("--assets");

let rpcId = 0;
async function rpc(method: string, params: unknown) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status} ${text.slice(0, 300)}`);
  const line = text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))?.slice(5);
  const json = JSON.parse(line ?? "{}");
  if (json.error) throw new Error(`${method}: ${JSON.stringify(json.error)}`);
  return json.result;
}

async function tool(name: string, args: Record<string, unknown>) {
  const r = await rpc("tools/call", { name, arguments: args });
  const text = (r.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n");
  console.log(`${r.isError ? "✗" : "✓"} ${name}: ${text.split("\n")[0]}`);
  if (r.isError) throw new Error(text);
  return { text, data: r.structuredContent as Record<string, unknown> | undefined };
}

const fixture = (file: string) => new URL(`../packages/renderer-remotion/fixtures/${file}`, import.meta.url);

await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "shorts-studio-smoke", version: "1" } });
const tools = await rpc("tools/list", {});
console.log(`✓ ${tools.tools.length} tools`);

const created = await tool("create_video", { title: `Smoke test ${new Date().toISOString().slice(0, 16)}`, style: "paper", size: "9:16" });
const video = String((created.data as { number?: number })?.number ?? /#(\d+)/.exec(created.text)?.[1]);
await tool("list_styles", {});
await tool("get_style", { style: "paper", parts: ["guide", "blocks"] });
await tool("list_voices", {});
const note = { client: "scripts/smoke-mcp.ts", model: "none" };
await tool("save_research", {
  video,
  brief: "Smoke test brief.",
  sources: [{ fact: "Gold is a precious metal", url: "https://en.wikipedia.org/wiki/Gold" }],
  ready: true,
  note: { ...note, summary: "One source, enough for a smoke test." },
});
await tool("move_video", { video, to: "script" });
type Spec = { scenes: unknown[] };
const example = getStyle("paper")!.example as unknown as Spec;
let script = JSON.stringify(withAssets ? example : { ...example, scenes: example.scenes.filter((s) => !JSON.stringify(s).includes('"asset:')) });
if (withAssets) {
  const swap = (from: string, to: string) => (script = script.split(`asset:${from}`).join(to));
  const data = await tool("upload_asset", { video, kind: "data", name: "Gold price", content: readFileSync(fixture("paper-gold-price.json"), "utf8") });
  swap("paper-gold-price", (data.data as { ref: string }).ref);
  const svg = await tool("upload_asset", { video, kind: "svg", name: "Vault door", content: readFileSync(fixture("paper-vault.svg"), "utf8") });
  swap("paper-vault", (svg.data as { ref: string }).ref);
  const bytes = readFileSync(fixture("paper-bullion.jpg"));
  const up = await tool("request_upload", { video, filename: "paper-bullion.jpg", contentType: "image/jpeg", sizeBytes: bytes.byteLength, license: "CC0", author: "Shorts Studio" });
  const { uploadUrl, ref } = up.data as { uploadUrl: string; ref: string };
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: bytes });
  if (!put.ok) throw new Error(`photo upload: HTTP ${put.status} ${await put.text()}`);
  console.log("✓ photo uploaded");
  swap("paper-bullion", ref);
}
await tool("validate_script", { video, script: JSON.parse(script) });
await tool("save_script", {
  video,
  script: JSON.parse(script),
  sound: { music: { tags: ["ambient"], reason: "Smoke test: the style's default mood." }, effects: [] },
  note: { ...note, nextStep: "Nothing: this is a smoke test." },
});
await tool("add_comment", { video, body: "Created by scripts/smoke-mcp.ts", step: "script" });
await tool("request_approval", { video, note: "Smoke test: no need to approve." });
if (withAssets) await tool("queue_job", { video, type: "stills" });
await tool("list_step_notes", { video });
await tool("get_video", { video, includeScript: false });
console.log(`\nDone: ${base}/videos/${video}`);
