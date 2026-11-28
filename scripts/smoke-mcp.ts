// Post-deploy smoke test: drives the MCP endpoint the way Claude does.
//
//   STUDIO_URL=https://studio.example.com STUDIO_MCP_KEY=ss_... npx tsx scripts/smoke-mcp.ts [--images]
//
// Creates a "Smoke test" listicle video, saves research and the format's
// example script, and reads it back. With --images it also imports the four
// example images from Wikimedia, points the script at them and queues stills,
// so a running worker renders them. Create the key in Settings → Connect Claude.

import { getFormat } from "@studio/formats";

const base = (process.env.STUDIO_URL ?? "http://localhost:3000").replace(/\/$/, "");
const key = process.env.STUDIO_MCP_KEY;
if (!key) {
  console.error("Set STUDIO_MCP_KEY (Settings → Connect Claude → Create personal key).");
  process.exit(2);
}
const withImages = process.argv.includes("--images");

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

// Wikimedia Commons files, with licence and author as stated on each file page.
const IMAGES: Record<string, { url: string; license: string; author: string }> = {
  "tiangong-station-render": {
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/25/Chinese_Tiangong_Space_Station.jpg/1280px-Chinese_Tiangong_Space_Station.jpg",
    license: "CC BY-SA 4.0",
    author: "Shujianyang",
  },
  "wentian-lab-interior": {
    url: "https://upload.wikimedia.org/wikipedia/commons/4/4b/Interior_of_Wentian.jpg",
    license: "CC BY 4.0",
    author: "China Manned Space Engineering Office",
  },
  "shenzhou-13-launch-archive": {
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/73/Launch_of_Shenzhou_13.jpg/1280px-Launch_of_Shenzhou_13.jpg",
    license: "CC BY-SA 4.0",
    author: "ForrestXYC, edited by Ib",
  },
  "long-march-2f-cutout": {
    url: "https://upload.wikimedia.org/wikipedia/commons/8/8e/CZ-2F_rendering.jpg",
    license: "CC BY-SA 4.0",
    author: "Shujianyang",
  },
};

await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "shorts-studio-smoke", version: "1" } });
const tools = await rpc("tools/list", {});
console.log(`✓ ${tools.tools.length} tools`);

const created = await tool("create_video", { title: `Smoke test ${new Date().toISOString().slice(0, 16)}`, format: "listicle" });
const video = String((created.data as { number?: number; video?: { number?: number } })?.number ?? (created.data as { video?: { number?: number } })?.video?.number ?? /#(\d+)/.exec(created.text)?.[1]);
await tool("get_format", { format: "listicle" });
await tool("save_research", {
  video,
  brief: "Smoke test brief.",
  sources: [{ fact: "Tiangong is China's space station", url: "https://en.wikipedia.org/wiki/Tiangong_space_station" }],
  ready: true,
});
let script = JSON.stringify(getFormat("listicle")!.example);
if (withImages) {
  for (const [ref, img] of Object.entries(IMAGES)) {
    const r = await tool("add_image", { video, url: img.url, license: img.license, author: img.author });
    const newRef = /asset:[A-Za-z0-9_]+/.exec(r.text)![0];
    script = script.split(`asset:${ref}`).join(newRef);
  }
}
await tool("validate_script", { video, script: JSON.parse(script) });
await tool("save_script", { video, script: JSON.parse(script) });
await tool("add_comment", { video, body: "Created by scripts/smoke-mcp.ts" });
if (withImages) {
  await tool("move_video", { video, to: "images" });
  await tool("queue_job", { video, type: "stills" });
}
await tool("get_video", { video });
console.log(`\nDone: ${base}/videos/${video}`);
