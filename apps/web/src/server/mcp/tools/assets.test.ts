// upload_asset and preview_asset as Claude calls them, on the real services.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@studio/contracts";
import { pixelMachineStyle as pm } from "@studio/formats";
import type { Ctx } from "../../context";
import { cubeGltf, glb, toBase64 } from "../../../../../../packages/assets/src/fixtures";
import { registerWorker, runNextJob, setupStudio } from "../../core/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../../env", async () => (await import("../../core/test-kit")).envMock);

const { createVideo, getVideoOrThrow } = await import("../../core/pipeline");
const { uploadAssetTool, previewAssetTool } = await import("./assets");
const { validateScriptTool } = await import("./script");
type Session = import("../session").McpSession;

let ctx: Ctx;
let r2: ReturnType<typeof setupStudio>["r2"];
beforeEach(() => {
  ({ claude: ctx, r2 } = setupStudio());
});
const session = () => ({ video: async (_ws: unknown, ref: string | number) => ({ ctx, video: await getVideoOrThrow(ctx, ref) }), appUrl: () => "https://studio.test" }) as unknown as Session;
const text = (r: { content: { type: string; text?: string }[] }) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");

describe("upload_asset and preview_asset", () => {
  it("refuses a broken object with its issues, stores a good one, then shows it once a worker drew it", async () => {
    const v = await createVideo(ctx, { title: "RSA", styleId: "pixel-machine", size: "9:16" });
    const bad = await uploadAssetTool.run({ video: v.number, kind: "parts", name: "lock", content: { kit: "pixel-machine", name: "lock", parts: [{ id: "a", kind: "box", role: "body", size: [1, 1, 1], parent: "b" }] } }, session());
    expect(bad.isError).toBe(true);
    expect(text(bad)).toMatch(/parts\.unknown_parent/);

    const good = await uploadAssetTool.run({ video: v.number, kind: "parts", name: "RSA padlock", content: pm.PADLOCK as unknown as Record<string, unknown> }, session());
    expect(good.isError).toBeFalsy();
    const ref = (good.structuredContent as { ref: string }).ref;
    expect(text(good)).toContain(ref);

    const queued = await previewAssetTool.run({ video: v.number, asset: ref }, session());
    expect(queued.structuredContent).toMatchObject({ queued: true, fresh: false });
    expect(text(queued)).toMatch(/Waiting for a worker/);
    const again = await previewAssetTool.run({ video: v.number, asset: ref }, session());
    expect(again.structuredContent).toMatchObject({ status: "queued" });

    const worker = await registerWorker(ctx, {
      protocol: PROTOCOL_VERSION,
      jobTypes: ["asset_still"],
      renderers: [{ id: "remotion", version: "t", styles: [{ id: "pixel-machine", versions: [1] }], assets: [{ id: "pixel-machine", versions: [1], kinds: ["parts"] }] }],
      voices: [],
    });
    await runNextJob(ctx, worker);
    // The fake worker registers its files without PUTting bytes; store two PNG headers as the blob route would.
    for (const a of await ctx.repo.assets.list(v.id, "preview")) await r2.put(a.r2Key, new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    const shown = await previewAssetTool.run({ video: v.number, asset: ref }, session());
    expect(shown.content.filter((c) => c.type === "image")).toHaveLength(2);
    expect(shown.structuredContent).toMatchObject({ fresh: true });
  });

  it("previews a model (assembled and exploded) and an SVG (on its plate), and says how the style restyles them", async () => {
    const v = await createVideo(ctx, { title: "Lock", styleId: "pixel-machine", size: "9:16" });
    const { json, bin } = cubeGltf();
    json.nodes = [{ name: "Lock", children: [1, 2] }, { name: "Body", mesh: 0 }, { name: "Key", mesh: 0, translation: [3, 0, 0] }];
    json.materials = [{ name: "Red plastic", pbrMetallicRoughness: { baseColorFactor: [0.8, 0.05, 0.05, 1], metallicFactor: 0 } }];
    const model = await uploadAssetTool.run({ video: v.number, kind: "model", name: "Lock", contentBase64: toBase64(glb(json, bin)) }, session());
    expect(model.isError).toBeFalsy();
    expect(text(model)).toMatch(/Part ids .*: lock, body, key/);
    expect(text(model)).toMatch(/Red plastic → accent/);
    expect(text(model)).toMatch(/Explodes by node: .*key/);
    expect(text(model)).toMatch(/preview_asset/);
    const svg = await uploadAssetTool.run({ video: v.number, kind: "svg", name: "Key profile", content: '<svg viewBox="0 0 20 10"><rect width="20" height="10" fill="#c33"/></svg>' }, session());
    expect(text(svg)).toMatch(/pictures/);
    const data = await uploadAssetTool.run({ video: v.number, kind: "data", name: "Table", content: "a,b\n1,2" }, session());

    const worker = await registerWorker(ctx, {
      protocol: PROTOCOL_VERSION,
      jobTypes: ["asset_still"],
      renderers: [{ id: "remotion", version: "t", styles: [{ id: "pixel-machine", versions: [1] }], assets: [{ id: "pixel-machine", versions: [1], kinds: ["parts", "model", "svg"] }] }],
      voices: [],
    });
    for (const [up, kind, views] of [
      [model, "model", ["assembled", "exploded"]],
      [svg, "svg", ["plate"]],
    ] as const) {
      const ref = (up.structuredContent as { ref: string }).ref;
      const queued = await previewAssetTool.run({ video: v.number, asset: ref }, session());
      expect(queued.structuredContent).toMatchObject({ queued: true });
      const payload = await runNextJob(ctx, worker);
      expect(payload).toMatchObject({ type: "asset_still", kind, size: "9:16", style: { id: "pixel-machine", version: 1 } });
      const stills = (await ctx.repo.assets.list(v.id, "preview")).filter((a) => (a.meta as { of?: string }).of === ref.slice(6));
      expect(stills.map((a) => (a.meta as { view?: string }).view).sort()).toEqual([...views].sort());
      for (const a of stills) await r2.put(a.r2Key, new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
      const shown = await previewAssetTool.run({ video: v.number, asset: ref }, session());
      expect(shown.content.filter((c) => c.type === "image")).toHaveLength(views.length);
    }
    // Pixel Machine draws no data table alone (Paper does).
    await expect(previewAssetTool.run({ video: v.number, asset: (data.structuredContent as { ref: string }).ref }, session())).rejects.toThrow(/draws Pixel Machine's kinds parts, model, svg/);
  });

  it("Paper: data tables, SVGs and images are previewed as the style draws them, images with their credit", async () => {
    const v = await createVideo(ctx, { title: "Gold", styleId: "paper", size: "9:16" });
    const data = await uploadAssetTool.run({ video: v.number, kind: "data", name: "Gold price", content: "period,usd\n2022,1800\n2023,1941" }, session());
    expect(data.isError).toBeFalsy();
    expect(text(data)).toMatch(/"label": "period"/);
    const svg = await uploadAssetTool.run({ video: v.number, kind: "svg", name: "Vault", content: '<svg viewBox="0 0 20 10"><rect width="20" height="10" fill="#fff" stroke="#000"/><circle cx="5" cy="5" r="2" fill="#f00"/></svg>' }, session());
    expect(text(svg)).toMatch(/line art/);
    expect(text(svg)).toMatch(/accent/);
    const image = await ctx.repo.assets.create({ videoId: v.id, kind: "image", filename: "bars.jpg", contentType: "image/jpeg", sizeBytes: 4, label: "Bars", license: "CC BY 4.0", author: "A. Author", status: "ready", createdBy: ctx.userId });
    const worker = await registerWorker(ctx, {
      protocol: PROTOCOL_VERSION,
      jobTypes: ["asset_still"],
      renderers: [{ id: "remotion", version: "t", styles: [{ id: "paper", versions: [1] }], assets: [{ id: "paper", versions: [1], kinds: ["data", "svg", "image"] }] }],
      voices: [],
    });
    for (const [ref, kind] of [
      [(data.structuredContent as { ref: string }).ref, "data"],
      [(svg.structuredContent as { ref: string }).ref, "svg"],
      [`asset:${image.id}`, "image"],
    ] as const) {
      const queued = await previewAssetTool.run({ video: v.number, asset: ref }, session());
      expect(queued.structuredContent).toMatchObject({ queued: true });
      const payload = await runNextJob(ctx, worker);
      expect(payload).toMatchObject({ type: "asset_still", kind, style: { id: "paper", version: 1 } });
      if (kind === "image") expect(payload).toMatchObject({ credit: "A. Author, CC BY 4.0" });
    }
  });

  it("a worker that previews only parts-kit objects is not handed a model's preview", async () => {
    const v = await createVideo(ctx, { title: "Lock", styleId: "pixel-machine", size: "9:16" });
    const { json, bin } = cubeGltf();
    const model = await uploadAssetTool.run({ video: v.number, kind: "model", name: "Cube", contentBase64: toBase64(glb(json, bin)) }, session());
    await previewAssetTool.run({ video: v.number, asset: (model.structuredContent as { ref: string }).ref }, session());
    const old = await registerWorker(ctx, {
      protocol: PROTOCOL_VERSION,
      jobTypes: ["asset_still"],
      renderers: [{ id: "remotion", version: "t", styles: [{ id: "pixel-machine", versions: [1] }], assets: [{ id: "pixel-machine", versions: [1], kinds: ["parts"] }] }],
      voices: [],
    });
    const { claimJob } = await import("../../core/jobs");
    expect(await claimJob(old, ["asset_still"])).toBeNull();
  });

  it("validate_script counts an uploaded object as the script's asset, not as a missing image", async () => {
    const v = await createVideo(ctx, { title: "RSA", styleId: "pixel-machine", size: "9:16" });
    const spec = JSON.parse(JSON.stringify(pm.pixelMachineExample));
    spec.meta.object = "asset:missing1";
    const before = await validateScriptTool.run({ video: v.number, script: spec }, session());
    expect(before.structuredContent).toMatchObject({ assetsNotUploaded: ["asset:missing1"] });
    expect(text(before)).toMatch(/upload_asset/);
    const up = await uploadAssetTool.run({ video: v.number, kind: "parts", name: "RSA padlock", content: pm.PADLOCK as unknown as Record<string, unknown> }, session());
    spec.meta.object = (up.structuredContent as { ref: string }).ref;
    const after = await validateScriptTool.run({ video: v.number, script: spec }, session());
    expect(after.structuredContent).toMatchObject({ ok: true, assetsNotUploaded: [] });
    expect(text(after)).not.toMatch(/not uploaded/);
  });
});
