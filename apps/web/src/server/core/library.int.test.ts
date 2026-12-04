// Asset kinds and the Library through the real services: SQLite with the real
// migrations and a fake R2. Upload checks for each kind (upload_asset and the
// signed-upload route), promote / use / remove semantics, sound picks that name
// Library sounds, and workspace isolation.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHIPTUNE_EXAMPLE } from "@studio/assets";
import { workspaceRepo } from "@studio/db";
import { pixelMachineStyle as pm } from "@studio/formats";
import { seedWorkspace } from "../../../../../packages/db/src/test-utils";
import { cubeGlb, toBase64, wavBytes } from "../../../../../packages/assets/src/fixtures";
import type { Ctx } from "../context";
import { registerWorker, runNextJob, setupStudio, type FakeR2 } from "./test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);

const { createVideo, saveScript } = await import("./pipeline");
const { uploadAsset } = await import("./assets");
const { createUpload, storeCheckedUpload } = await import("./media");
const { listLibraryAssets, listLibrarySounds, promoteAsset, removeLibraryItem, startSoundUploads, styleLibrarySlice, updateLibrarySound, takeLibraryItem } = await import("./library");
const { loadVideoState } = await import("./state");
const { pruneOldFiles, queueJob } = await import("./jobs");

let ctx: Ctx;
let r2: FakeR2;
let sqlite: ReturnType<typeof setupStudio>["sqlite"];
beforeEach(() => {
  ({ ctx, r2, sqlite } = setupStudio());
});

const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);
const pixelVideo = (title = "RSA") => createVideo(ctx, { title, styleId: "pixel-machine", size: "9:16" });
const HOSTILE_SVG = '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><a href="javascript:x"><rect width="5" height="5" fill="url(https://evil.example/f)"/></a></svg>';

describe("upload_asset: every kind with its checks", () => {
  it("stores an SVG sanitised, with what was removed as warnings", async () => {
    const v = await pixelVideo();
    const r = await uploadAsset(ctx, v.id, { kind: "svg", name: "Padlock outline", value: HOSTILE_SVG });
    expect(r.ok).toBe(true);
    expect(r.asset).toMatchObject({ kind: "svg", contentType: "image/svg+xml", width: 10, height: 10, status: "ready" });
    const stored = text(r2.objects.get(r.asset!.r2Key));
    expect(stored).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>');
    expect(r.issues.every((i) => i.severity === "warning")).toBe(true);
    expect((r.asset!.meta as { warnings: unknown[] }).warnings.length).toBeGreaterThanOrEqual(3);
  });

  it("stores a GLB from base64 with its stats, a CSV table normalised, a WAV with its length, a recipe", async () => {
    const v = await pixelVideo();
    const model = await uploadAsset(ctx, v.id, { kind: "model", name: "Cube", base64: toBase64(cubeGlb()) });
    expect(model.asset).toMatchObject({ kind: "model", contentType: "model/gltf-binary", filename: "cube.glb" });
    expect(model.summary).toMatchObject({ triangles: 12, materials: ["Brass"] });

    const table = await uploadAsset(ctx, v.id, { kind: "data", name: "Gold", value: "year,tonnes\n2019,100\n2020,120\n" });
    expect(table.asset).toMatchObject({ kind: "data", contentType: "application/json" });
    expect(JSON.parse(text(r2.objects.get(table.asset!.r2Key)))).toEqual({ columns: [{ name: "year", type: "number" }, { name: "tonnes", type: "number" }], rows: [[2019, 100], [2020, 120]] });
    const json = await uploadAsset(ctx, v.id, { kind: "data", name: "Rows", value: [{ a: 1 }] });
    expect(json.ok).toBe(true);

    const sound = await uploadAsset(ctx, v.id, { kind: "sound", name: "Riser", base64: toBase64(wavBytes(1.25)) });
    expect(sound.asset).toMatchObject({ kind: "sound", contentType: "audio/wav", durationMs: 1250 });

    const recipe = await uploadAsset(ctx, v.id, { kind: "sound_recipe", name: "Bed", value: CHIPTUNE_EXAMPLE });
    expect(recipe.asset).toMatchObject({ kind: "sound_recipe", durationMs: 8000 });

    const state = await loadVideoState(ctx, (await ctx.repo.videos.get(v.id))!);
    expect(state.descriptionAssets.map((a) => a.kind).sort()).toEqual(["data", "data", "model", "sound", "sound_recipe"]);
  });

  it("refuses what fails and stores nothing", async () => {
    const v = await pixelVideo();
    const { json, bin } = (await import("../../../../../packages/assets/src/fixtures")).cubeGltf();
    json.buffers = [{ byteLength: bin.byteLength, uri: "https://evil.example/cube.bin" }];
    const external = await uploadAsset(ctx, v.id, { kind: "model", name: "x", value: json });
    expect(external.ok).toBe(false);
    expect(external.issues.map((i) => i.code)).toContain("model.external_uri");
    expect((await uploadAsset(ctx, v.id, { kind: "svg", name: "x", value: "<!DOCTYPE x><svg/>" })).issues[0]!.code).toBe("svg.syntax");
    expect((await uploadAsset(ctx, v.id, { kind: "sound", name: "x", base64: toBase64(new TextEncoder().encode("<html>")) })).issues[0]!.code).toBe("asset.type");
    expect((await uploadAsset(ctx, v.id, { kind: "sound_recipe", name: "x", value: { ...CHIPTUNE_EXAMPLE, code: "x()" } })).ok).toBe(false);
    expect((await uploadAsset(ctx, v.id, { kind: "data", name: "x", value: "a,b\n1\n" })).ok).toBe(false);
    expect(await ctx.repo.assets.list(v.id)).toEqual([]);
    expect(r2.objects.size).toBe(0);
  });

  it("the script can name an SVG, model or table; uploaded kinds are never pruned", async () => {
    const v = await pixelVideo();
    const svg = await uploadAsset(ctx, v.id, { kind: "svg", name: "x", value: '<svg viewBox="0 0 1 1"><rect/></svg>' });
    const spec = JSON.parse(JSON.stringify(pm.pixelMachineExample));
    spec.meta.object = `asset:${svg.asset!.id}`;
    await saveScript(ctx, v.id, spec, { allowErrors: true });
    const state = await loadVideoState(ctx, (await ctx.repo.videos.get(v.id))!);
    expect(state.missingImages).toEqual([]);
    await pruneOldFiles(ctx, v.id);
    expect(await ctx.repo.assets.get(svg.asset!.id)).not.toBeNull();
    expect(r2.objects.has(svg.asset!.r2Key)).toBe(true);
  });
});

describe("signed uploads run the same checks", () => {
  it("an SVG asset is sanitised when its bytes arrive; a broken model is refused and removed", async () => {
    const v = await pixelVideo();
    const { asset } = await createUpload(ctx, { videoId: v.id, kind: "svg", filename: "x.svg", contentType: "image/svg+xml", sizeBytes: HOSTILE_SVG.length });
    const r = await storeCheckedUpload(ctx.env, "ws1", asset, new TextEncoder().encode(HOSTILE_SVG));
    expect(r.ok).toBe(true);
    expect(text(r2.objects.get(asset.r2Key))).not.toMatch(/script|onload|javascript|evil/);
    expect((await ctx.repo.assets.get(asset.id))!.status).toBe("ready");

    const bad = (await createUpload(ctx, { videoId: v.id, kind: "model", filename: "m.glb", contentType: "model/gltf-binary", sizeBytes: 10 })).asset;
    const refused = await storeCheckedUpload(ctx.env, "ws1", bad, new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 99, 0, 0, 0]));
    expect(refused.ok).toBe(false);
    expect(await ctx.repo.assets.get(bad.id)).toBeNull();
    expect(r2.objects.has(bad.r2Key)).toBe(false);
  });

  it("an SVG image (logo, flag) is sanitised too", async () => {
    const v = await createVideo(ctx, { title: "Gold", styleId: "paper" });
    const { asset } = await createUpload(ctx, { videoId: v.id, kind: "image", filename: "flag.svg", contentType: "image/svg+xml", provenance: { license: "PD", author: "X" } });
    await storeCheckedUpload(ctx.env, "ws1", asset, new TextEncoder().encode(HOSTILE_SVG));
    expect(text(r2.objects.get(asset.r2Key))).not.toMatch(/script|onload/);
  });
});

describe("the Library: promote, use by reference, remove", () => {
  it("promote copies the file into the Library, tagged with the style; promoting again returns the same entry", async () => {
    const a = await pixelVideo("A");
    const up = await uploadAsset(ctx, a.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const p = await promoteAsset(ctx, a.id, `asset:${up.asset!.id}`, { tags: ["Lock", "security", "lock"] });
    expect(p.created).toBe(true);
    expect(p.entry).toMatchObject({ name: "RSA padlock", kind: "parts", styleId: "pixel-machine", styleVersion: 1, tags: ["lock", "security"], fromVideoId: a.id, fromAssetId: up.asset!.id });
    const file = (await ctx.repo.assets.get(p.entry.fileId))!;
    expect(file.videoId).toBeNull();
    expect(file.r2Key).toMatch(/^ws\/ws1\/library\/parts\//);
    expect(r2.objects.get(file.r2Key)).toEqual(r2.objects.get(up.asset!.r2Key));
    expect((await promoteAsset(ctx, a.id, up.asset!.id)).created).toBe(false);
    expect(await listLibraryAssets(ctx, { styleId: "pixel-machine" })).toHaveLength(1);
    expect(await listLibraryAssets(ctx, { styleId: "paper" })).toHaveLength(0);
    // Sounds and recipes are not promoted.
    const rec = await uploadAsset(ctx, a.id, { kind: "sound_recipe", name: "Bed", value: CHIPTUNE_EXAMPLE });
    await expect(promoteAsset(ctx, a.id, rec.asset!.id)).rejects.toThrow(/the Library takes parts, svg, model, image/);
  });

  it("a later video in the style uses it without uploading: its own asset row on the Library file; removing the entry breaks nothing", async () => {
    const a = await pixelVideo("A");
    const up = await uploadAsset(ctx, a.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const { entry } = await promoteAsset(ctx, a.id, up.asset!.id);
    const b = await pixelVideo("B");
    const used = await takeLibraryItem(ctx, b.id, entry.ref);
    expect(used.created).toBe(true);
    expect(used.asset).toMatchObject({ videoId: b.id, kind: "parts", status: "ready", label: "RSA padlock" });
    expect(used.asset.r2Key).toBe((await ctx.repo.assets.get(entry.fileId))!.r2Key);
    expect((await takeLibraryItem(ctx, b.id, entry.ref)).asset.id).toBe(used.asset.id);
    expect(r2.objects.size).toBe(2); // the video A original and the Library copy: nothing re-uploaded

    const spec = JSON.parse(JSON.stringify(pm.pixelMachineExample));
    spec.meta.object = `asset:${used.asset.id}`;
    await saveScript(ctx, b.id, spec, { allowErrors: true });
    const missing = async () => (await loadVideoState(ctx, (await ctx.repo.videos.get(b.id))!)).missingImages;
    expect(await missing()).toEqual([]);

    await removeLibraryItem(ctx, entry.ref);
    expect(await listLibraryAssets(ctx)).toHaveLength(0);
    expect(await missing()).toEqual([]);
    expect(r2.objects.has(used.asset.r2Key)).toBe(true);
    await expect(takeLibraryItem(ctx, b.id, entry.ref)).rejects.toThrow(/not in this workspace's Library/);
    // Deleting video A's own asset does not touch the Library or B either.
    await ctx.repo.assets.softDelete(up.asset!.id);
    expect(await missing()).toEqual([]);
  });

  it("assets are used only by videos in their style", async () => {
    const a = await pixelVideo("A");
    const up = await uploadAsset(ctx, a.id, { kind: "svg", name: "Key", value: '<svg viewBox="0 0 1 1"><rect/></svg>' });
    const { entry } = await promoteAsset(ctx, a.id, up.asset!.id);
    const paper = await createVideo(ctx, { title: "Gold", styleId: "paper" });
    await expect(takeLibraryItem(ctx, paper.id, entry.ref)).rejects.toThrow(/tagged with Pixel Machine; #\d+ is in Paper/);
  });
});

describe("Library sounds", () => {
  async function uploadSound(name: string, kind: "music" | "effect", tags: string[], seconds = 2) {
    const [u] = await startSoundUploads(ctx, [{ filename: `${name}.wav`, contentType: "audio/x-wav", sizeBytes: 100, name, kind, tags, tempoBpm: kind === "music" ? 120 : null }]);
    const file = (await ctx.repo.assets.get(u!.fileId))!;
    const r = await storeCheckedUpload(ctx.env, "ws1", file, wavBytes(seconds));
    expect(r.ok).toBe(true);
    return u!;
  }

  it("a person uploads sounds: pending until the bytes arrive, then measured; licence is optional; tags edit", async () => {
    const [u] = await startSoundUploads(ctx, [{ filename: "loop_one.mp3", contentType: "", sizeBytes: 100, kind: "music", tags: ["Chiptune"] }]);
    expect(await listLibrarySounds(ctx)).toHaveLength(0);
    expect((await listLibrarySounds(ctx, { includePending: true }))[0]).toMatchObject({ name: "loop one", status: "pending", contentType: "audio/mpeg", license: null });
    // A file that is not what it says is refused and its entry goes with it.
    const refused = await storeCheckedUpload(ctx.env, "ws1", (await ctx.repo.assets.get(u!.fileId))!, wavBytes(1));
    expect(refused.issues[0]!.code).toBe("audio.type_mismatch");
    expect(await listLibrarySounds(ctx, { includePending: true })).toHaveLength(0);

    const s = await uploadSound("Arcade", "music", ["chiptune", "upbeat"], 3);
    const [listed] = await listLibrarySounds(ctx);
    expect(listed).toMatchObject({ id: s.id, ref: `library:${s.id}`, name: "Arcade", kind: "music", tempoBpm: 120, durationMs: 3000, status: "ready", tags: ["chiptune", "upbeat"] });
    await updateLibrarySound(ctx, s.id, { tags: ["8-bit", "Loop"], license: "Own work" });
    expect((await listLibrarySounds(ctx, { tags: ["loop"] }))[0]).toMatchObject({ tags: ["8-bit", "loop"], license: "Own work" });
    await expect(startSoundUploads(ctx, [{ filename: "x.exe", contentType: "application/x-msdownload", sizeBytes: 10 }])).rejects.toThrow(/WAV, MP3 or Ogg/);
  });

  it("a style's slice: its assets, and sounds matching its music and effect tags", async () => {
    await uploadSound("Arcade", "music", ["chiptune"]);
    await uploadSound("Zap", "effect", ["zap"]);
    await uploadSound("Strings", "music", ["orchestral"]);
    await uploadSound("Chiptune hit", "effect", ["chiptune"]); // a music tag on an effect does not count
    const slice = await styleLibrarySlice(ctx, "pixel-machine");
    expect(slice.sounds.map((s) => s.name).sort()).toEqual(["Arcade", "Zap"]);
  });

  it("save_script's sound names a Library sound: it becomes the video's asset, which outlives the Library entry", async () => {
    const s = await uploadSound("Arcade", "music", ["chiptune"]);
    const v = await pixelVideo();
    const recipe = await uploadAsset(ctx, v.id, { kind: "sound_recipe", name: "Stings", value: CHIPTUNE_EXAMPLE });
    const r = await saveScript(ctx, v.id, pm.pixelMachineExample, {
      allowErrors: true,
      sound: { music: { ref: `library:${s.id}`, reason: "The upbeat loop the owner uploaded fits the pace." }, effects: [{ ref: `asset:${recipe.asset!.id}`, reason: "Effects generated from this video's recipe." }] },
    });
    expect(r.saved).toBe(true);
    const music = r.state.sound!.music!;
    expect(music).toMatchObject({ library: `library:${s.id}`, name: "Arcade", assetKind: "sound" });
    const own = (await ctx.repo.assets.get(music.ref!.slice(6)))!;
    expect(own).toMatchObject({ videoId: v.id, kind: "sound", durationMs: 2000 });
    expect(r.state.sound!.effects[0]).toMatchObject({ ref: `asset:${recipe.asset!.id}`, assetKind: "sound_recipe" });
    const notes = await ctx.repo.stepNotes.list(v.id);
    expect(JSON.stringify(notes)).toContain(`library:${s.id}`);

    await removeLibraryItem(ctx, `library:${s.id}`);
    expect(await ctx.repo.assets.get(own.id)).not.toBeNull();
    expect(r2.objects.has(own.r2Key)).toBe(true);

    const other = await pixelVideo("Other");
    await expect(saveScript(ctx, other.id, pm.pixelMachineExample, { allowErrors: true, sound: { music: { ref: `asset:${recipe.asset!.id}`, reason: "Not this video's." } } })).rejects.toThrow(/not an asset of/);
    await expect(saveScript(ctx, other.id, pm.pixelMachineExample, { allowErrors: true, sound: { music: { ref: "library:lib_x", reason: "Not a sound at all." } } })).rejects.toThrow(/not a Library sound/);
  });
});

describe("sound at render", () => {
  it("a render carries what was picked (a Library track as music with its tempo, an effect file at its cue) and records what was mixed", async () => {
    const [u] = await startSoundUploads(ctx, [{ filename: "arcade.wav", contentType: "audio/x-wav", sizeBytes: 100, name: "Arcade", kind: "music", tags: ["chiptune"], tempoBpm: 120 }]);
    await storeCheckedUpload(ctx.env, "ws1", (await ctx.repo.assets.get(u!.fileId))!, wavBytes(3));
    const v = await pixelVideo();
    const obj = await uploadAsset(ctx, v.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const hit = await uploadAsset(ctx, v.id, { kind: "sound", name: "Hit", base64: toBase64(wavBytes(0.3)) });
    const spec = JSON.parse(JSON.stringify(pm.pixelMachineExample));
    spec.meta.object = `asset:${obj.asset!.id}`;
    const base = await saveScript(ctx, v.id, spec, {});
    const styleHash = base.state.renderHash;
    const r = await saveScript(ctx, v.id, spec, {
      sound: {
        music: { ref: `library:${u!.id}`, reason: "The owner's upbeat loop fits the pace." },
        effects: [
          { ref: `asset:${hit.asset!.id}`, cue: "card", reason: "A punchier hit for every card." },
          { ref: `asset:${hit.asset!.id}`, tags: ["thud"], reason: "Names no cue of the style." },
        ],
      },
    });
    const plan = r.state.soundPlan;
    expect(plan.music).toMatchObject({ source: "file", library: `library:${u!.id}`, name: "Arcade" });
    expect(plan.effects).toEqual([expect.objectContaining({ source: "file", cue: "card", assetId: hit.asset!.id })]);
    expect(plan.notes.join(" ")).toMatch(/names no cue/);
    // Choosing sound makes earlier renders out of date.
    expect(r.state.renderHash).not.toBe(styleHash);

    const worker = await registerWorker(ctx);
    await queueJob(ctx, v.id, "render", { quality: "draft" });
    const payload = await runNextJob(ctx, worker);
    expect(payload.type).toBe("render");
    if (payload.type !== "render") return;
    expect(payload.sound!.music).toMatchObject({ source: "file", assetId: plan.music!.assetId, library: `library:${u!.id}`, tempo: 120 });
    expect(payload.sound!.music!.url).toMatch(/^https?:/);
    expect(payload.sound!.effects).toEqual([expect.objectContaining({ cue: "card", source: "file", assetId: hit.asset!.id })]);
    const state = await loadVideoState(ctx, (await ctx.repo.videos.get(v.id))!);
    expect(state.latestDraft!.meta).toMatchObject({ sounds: { music: { source: "file", library: `library:${u!.id}` }, loudnessLufs: -14 } });
    expect(state.draftFresh).toBe(true);
  });

  it("nothing picked: no sound in the payload, the style's recipe makes it, and old render hashes still hold", async () => {
    const v = await pixelVideo();
    const obj = await uploadAsset(ctx, v.id, { kind: "parts", name: "RSA padlock", value: pm.PADLOCK });
    const spec = JSON.parse(JSON.stringify(pm.pixelMachineExample));
    spec.meta.object = `asset:${obj.asset!.id}`;
    const r = await saveScript(ctx, v.id, spec, { sound: { music: { tags: ["chiptune"], reason: "The style's own bed." } } });
    expect(r.state.soundPlan).toEqual({ music: null, effects: [], notes: [] });
    const worker = await registerWorker(ctx);
    await queueJob(ctx, v.id, "render", { quality: "draft" });
    const payload = await runNextJob(ctx, worker);
    expect(payload.type === "render" && payload.sound).toBeFalsy();
  });
});

describe("Library isolation", () => {
  it("another workspace sees none of it and cannot use it or share its files", async () => {
    const a = await pixelVideo("A");
    const up = await uploadAsset(ctx, a.id, { kind: "svg", name: "Key", value: '<svg viewBox="0 0 1 1"><rect/></svg>' });
    const { entry } = await promoteAsset(ctx, a.id, up.asset!.id);
    seedWorkspace(sqlite, "ws2", "intruder");
    const repo2 = workspaceRepo(ctx.db, "ws2");
    const ctx2: Ctx = { ...ctx, repo: repo2, workspaceId: "ws2", userId: "intruder", actor: { kind: "user", userId: "intruder" } };
    expect(await listLibraryAssets(ctx2)).toEqual([]);
    expect(await listLibrarySounds(ctx2, { includePending: true })).toEqual([]);
    expect(await repo2.library.assets.get(entry.id)).toBeNull();
    const v2 = await createVideo(ctx2, { title: "Theirs", styleId: "pixel-machine", size: "9:16" }).catch(() => null);
    if (v2) await expect(takeLibraryItem(ctx2, v2.id, entry.ref)).rejects.toThrow(/not in this workspace's Library/);
    await expect(repo2.assets.create({ sharesFileOf: { r2Key: up.asset!.r2Key }, videoId: null, kind: "svg", contentType: "image/svg+xml" })).rejects.toThrow(/own workspace/);
    await expect(removeLibraryItem(ctx2, entry.ref)).rejects.toThrow(/not in this workspace's Library/);
    expect(await listLibraryAssets(ctx)).toHaveLength(1);
  });
});
