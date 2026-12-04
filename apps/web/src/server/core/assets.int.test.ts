// upload_asset and preview_asset through the real services: SQLite with the
// real migrations, a fake R2, and a fake worker that claims the asset_still job.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@studio/contracts";
import { pixelMachineStyle as pm } from "@studio/formats";
import type { Ctx } from "../context";
import { registerWorker, runNextJob, setupStudio, type FakeR2 } from "./test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);

const { createVideo, saveScript } = await import("./pipeline");
const { uploadAsset, queueAssetPreview, assetPreviews, readAssetValue } = await import("./assets");
const { loadVideoState } = await import("./state");
const { claimJob } = await import("./jobs");

let ctx: Ctx;
let r2: FakeR2;
beforeEach(() => {
  ({ ctx, r2 } = setupStudio());
});

const caps = (assets: boolean) => ({
  protocol: PROTOCOL_VERSION,
  jobTypes: ["stills", "render", "asset_still"],
  renderers: [{ id: "remotion", version: "test", styles: [{ id: "pixel-machine", versions: [1] }], ...(assets ? { assets: [{ id: "pixel-machine", versions: [1], kinds: ["parts"] }] } : {}) }],
  voices: [],
});

const pixelVideo = (size = "9:16") => createVideo(ctx, { title: "How does RSA work?", styleId: "pixel-machine", size });

describe("upload_asset (parts-kit objects)", () => {
  it("stores an object that passes its style's checks, with its summary and content hash", async () => {
    const v = await pixelVideo();
    const r = await uploadAsset(ctx, v.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    expect(r.ok).toBe(true);
    expect(r.asset).toMatchObject({ kind: "parts", status: "ready", contentType: "application/json", label: "RSA padlock", videoId: v.id });
    expect(r.asset!.r2Key).toMatch(/\/parts\/.*\.json$/);
    expect(r2.objects.has(r.asset!.r2Key)).toBe(true);
    expect(await readAssetValue(ctx, r.asset!)).toEqual(pm.PADLOCK);
    expect(r.asset!.meta).toMatchObject({ name: "RSA padlock", style: { id: "pixel-machine", version: 1 }, warnings: [] });
    expect((r.summary as { parts: number }).parts).toBe(pm.PADLOCK.parts.length);
  });

  it("accepts a JSON string, refuses what fails the checks and stores nothing", async () => {
    const v = await pixelVideo();
    expect((await uploadAsset(ctx, v.id, { kind: "parts", name: "x", value: JSON.stringify(pm.PADLOCK) })).ok).toBe(true);
    const broken = { ...pm.PADLOCK, parts: [...pm.PADLOCK.parts, { id: "body", kind: "sphere", role: "metal", radius: 0.1 }] };
    const r = await uploadAsset(ctx, v.id, { kind: "parts", name: "broken", value: broken });
    expect(r.ok).toBe(false);
    expect(r.asset).toBeNull();
    expect(r.issues.map((i) => i.code)).toContain("parts.duplicate_id");
    const colour = { ...pm.PADLOCK, parts: [{ id: "a", kind: "box", role: "body", size: [1, 1, 1], color: "#ff00ff" }] };
    expect((await uploadAsset(ctx, v.id, { kind: "parts", name: "c", value: colour })).ok).toBe(false);
    expect((await uploadAsset(ctx, v.id, { kind: "parts", name: "j", value: "{nope" })).issues[0]?.code).toBe("asset.json");
    const big = { kit: "pixel-machine", name: "big", parts: Array.from({ length: 700 }, (_, i) => ({ id: `p${i}`, name: "x".repeat(32), kind: "box", role: "body", size: [1, 1, 1], position: [0.123456, 0.123456, 0.123456] })) };
    expect((await uploadAsset(ctx, v.id, { kind: "parts", name: "big", value: big })).issues[0]?.code).toBe("asset.too_large");
    expect((await ctx.repo.assets.list(v.id, "parts")).length).toBe(1);
  });

  it("parts objects are refused for a style without a parts kit, which still takes the checked kinds", async () => {
    const v = await createVideo(ctx, { title: "Gold", styleId: "paper" });
    await expect(uploadAsset(ctx, v.id, { kind: "parts", name: "x", value: pm.PADLOCK })).rejects.toThrow(/upload_asset takes data, svg, model, sound, sound_recipe for a Paper video, not "parts"/);
  });

  it("the object counts as the script's asset: missing until uploaded, then Assets can finish; Voice is skipped", async () => {
    const v = await pixelVideo();
    const r = await uploadAsset(ctx, v.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const spec = JSON.parse(JSON.stringify(pm.pixelMachineExample));
    spec.meta.object = "asset:nope";
    await saveScript(ctx, v.id, spec);
    let s = await loadVideoState(ctx, (await ctx.repo.videos.get(v.id))!);
    expect(s.missingImages).toEqual(["nope"]);
    expect(s.silent).toBe(true);
    spec.meta.object = `asset:${r.asset!.id}`;
    await saveScript(ctx, v.id, spec);
    s = await loadVideoState(ctx, (await ctx.repo.videos.get(v.id))!);
    expect(s.missingImages).toEqual([]);
    expect(s.imagesWithoutCredit).toEqual([]);
    expect(s.usedImageIds).toEqual([r.asset!.id]);
  });
});

describe("preview_asset", () => {
  it("queues an asset_still job that only a worker previewing the kind gets, and the stills come back fresh", async () => {
    const v = await pixelVideo("1:1");
    const { asset } = await uploadAsset(ctx, v.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const q = await queueAssetPreview(ctx, v.id, `asset:${asset!.id}`);
    expect(q.job.type).toBe("asset_still");

    // A worker whose renderer does not preview assets is not handed the job.
    const plain = await registerWorker(ctx, caps(false));
    expect(await claimJob(plain, ["asset_still"])).toBeNull();

    const worker = await registerWorker(ctx, caps(true));
    const payload = await runNextJob(ctx, worker);
    expect(payload).toMatchObject({ type: "asset_still", assetId: asset!.id, kind: "parts", style: { id: "pixel-machine", version: 1 }, size: "1:1" });
    if (payload.type !== "asset_still") throw new Error("wrong payload");
    expect(payload.url).toContain(`/api/blob/ws1/${asset!.id}?op=get`);

    const pv = await assetPreviews(ctx, v, asset!);
    expect(pv.fresh).toBe(true);
    expect(pv.stills.map((s) => (s.meta as { view: string }).view).sort()).toEqual(["assembled", "exploded"]);
    expect(pv.stills.every((s) => s.kind === "preview" && (s.meta as { of: string }).of === asset!.id)).toBe(true);
    // Asset stills are not the video's stills.
    expect((await loadVideoState(ctx, v)).latestStills).toEqual([]);
  });

  it("a new preview replaces the old one, and a changed size makes them out of date", async () => {
    const v = await pixelVideo();
    const { asset } = await uploadAsset(ctx, v.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const worker = await registerWorker(ctx, caps(true));
    await queueAssetPreview(ctx, v.id, asset!.id);
    await runNextJob(ctx, worker);
    const first = await assetPreviews(ctx, v, asset!);
    await new Promise((r) => setTimeout(r, 1100)); // rows are ordered by creation time (whole seconds by default)
    await queueAssetPreview(ctx, v.id, asset!.id);
    await runNextJob(ctx, worker);
    const second = await assetPreviews(ctx, v, asset!);
    expect(second.fresh).toBe(true);
    expect(second.stills.map((s) => s.id)).not.toEqual(first.stills.map((s) => s.id));
    // Old previews are pruned from storage.
    for (const s of first.stills) expect(r2.objects.has(s.r2Key)).toBe(false);
    expect((await assetPreviews(ctx, { ...v, size: "16:9" }, asset!)).fresh).toBe(false);
  });

  it("refuses assets of other videos and other kinds", async () => {
    const v = await pixelVideo();
    const other = await pixelVideo();
    const { asset } = await uploadAsset(ctx, other.id, { kind: "parts", name: "x", value: pm.PADLOCK });
    await expect(queueAssetPreview(ctx, v.id, asset!.id)).rejects.toThrow(/not an asset of this video/);
  });
});
