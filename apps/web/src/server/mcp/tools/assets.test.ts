// upload_asset and preview_asset as Claude calls them, on the real services.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@studio/contracts";
import { pixelMachineStyle as pm } from "@studio/formats";
import type { Ctx } from "../../context";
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
