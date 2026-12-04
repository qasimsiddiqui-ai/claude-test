// upload_asset (new kinds), list_library, promote_asset, use_library_item and
// get_style's Library slice as Claude calls them, on the real services.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHIPTUNE_EXAMPLE } from "@studio/assets";
import { pixelMachineStyle as pm } from "@studio/formats";
import { cubeGlb, toBase64, wavBytes } from "../../../../../../packages/assets/src/fixtures";
import type { Ctx } from "../../context";
import { setupStudio } from "../../core/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../../env", async () => (await import("../../core/test-kit")).envMock);

const { createVideo, getVideoOrThrow } = await import("../../core/pipeline");
const { startSoundUploads } = await import("../../core/library");
const { storeCheckedUpload } = await import("../../core/media");
const { uploadAssetTool } = await import("./assets");
const { requestUploadTool } = await import("./media");
const { listLibraryTool, promoteAssetTool, useLibraryItemTool } = await import("./library");
const { getStyleTool } = await import("./styles");
const { saveScriptTool } = await import("./script");
const { getVideo } = await import("./videos");
type Session = import("../session").McpSession;

let ctx: Ctx;
beforeEach(() => {
  ({ claude: ctx } = setupStudio());
});
const session = () =>
  ({
    ctx: async () => ctx,
    video: async (_ws: unknown, ref: string | number) => ({ ctx, video: await getVideoOrThrow(ctx, ref) }),
    appUrl: () => "https://studio.test",
  }) as unknown as Session;
const text = (r: { content: { type: string; text?: string }[] }) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
type Structured = Record<string, unknown>;

describe("upload_asset: the new kinds", () => {
  it("SVG, GLB, table, sound and recipe, each with a summary line; a refused one lists its issues", async () => {
    const v = await createVideo(ctx, { title: "RSA", styleId: "pixel-machine", size: "9:16" });
    const svg = await uploadAssetTool.run({ video: v.number, kind: "svg", name: "Key", content: '<svg viewBox="0 0 20 10" onclick="x()"><path d="M0 0h20"/></svg>' }, session());
    expect(svg.isError).toBeFalsy();
    expect(text(svg)).toMatch(/1 paths|elements kept/);
    expect(text(svg)).toMatch(/Removed attribute onclick/);
    const glb = await uploadAssetTool.run({ video: v.number, kind: "model", name: "Cube", contentBase64: toBase64(cubeGlb()) }, session());
    expect(text(glb)).toMatch(/GLB, 12 triangles, 1 meshes, 1 materials/);
    const csv = await uploadAssetTool.run({ video: v.number, kind: "data", name: "Gold", content: "year,t\n2020,1\n" }, session());
    expect(text(csv)).toMatch(/1 rows; columns year \(number\), t \(number\)/);
    const wav = await uploadAssetTool.run({ video: v.number, kind: "sound", name: "Hit", contentBase64: toBase64(wavBytes(0.5)) }, session());
    expect(text(wav)).toMatch(/PCM 16-bit, 0\.5 s/);
    expect(text(wav)).toMatch(/save_script's sound/);
    const recipe = await uploadAssetTool.run({ video: v.number, kind: "sound_recipe", name: "Bed", content: CHIPTUNE_EXAMPLE as unknown as Record<string, unknown> }, session());
    expect(text(recipe)).toMatch(/chiptune at 120 bpm in A minor, 4 bars/);
    const bad = await uploadAssetTool.run({ video: v.number, kind: "svg", name: "x", content: "<html/>" }, session());
    expect(bad.isError).toBe(true);
    expect(text(bad)).toMatch(/svg\.syntax/);
    expect((await uploadAssetTool.run({ video: v.number, kind: "svg", name: "x" }, session())).isError).toBe(true);

    const d = await getVideo.run({ video: v.number }, session());
    expect(text(d)).toMatch(/SVG \(sanitised; restyled at render\)/);
    expect(text(d)).toMatch(/3D model/);
    expect((d.structuredContent as Structured).objects).toHaveLength(5);
  });

  it("request_upload issues a link for a large asset; images still need licence and author", async () => {
    const v = await createVideo(ctx, { title: "RSA", styleId: "pixel-machine", size: "9:16" });
    const r = await requestUploadTool.run({ video: v.number, kind: "model", filename: "engine.glb", contentType: "model/gltf-binary", sizeBytes: 1000 }, session());
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as Structured).uploadUrl).toMatch(/\/api\/blob\/ws1\//);
    expect((await requestUploadTool.run({ video: v.number, filename: "a.jpg", contentType: "image/jpeg" }, session())).isError).toBe(true);
    await expect(requestUploadTool.run({ video: v.number, kind: "sound", filename: "a.flac", contentType: "audio/flac" }, session())).rejects.toThrow(/cannot be audio\/flac/);
  });
});

describe("the Library over MCP", () => {
  it("promote_asset, list_library by style, use_library_item in a later video, and get_style's slice", async () => {
    const a = await createVideo(ctx, { title: "RSA", styleId: "pixel-machine", size: "9:16" });
    const up = await uploadAssetTool.run({ video: a.number, kind: "parts", name: "RSA padlock", content: pm.PADLOCK as unknown as Record<string, unknown> }, session());
    const ref = (up.structuredContent as { ref: string }).ref;
    const p = await promoteAssetTool.run({ video: a.number, asset: ref, tags: ["lock"] }, session());
    expect(text(p)).toMatch(/^Promoted `library:lib_/);
    const libRef = ((p.structuredContent as Structured).entry as { ref: string }).ref;
    expect(text(await promoteAssetTool.run({ video: a.number, asset: ref }, session()))).toMatch(/^Already in the Library/);

    const listed = await listLibraryTool.run({ section: "assets", style: "pixel-machine" }, session());
    expect(text(listed)).toContain(libRef);
    expect(text(listed)).toMatch(/RSA padlock\*\* · parts · style pixel-machine v1 · lock/);
    expect(text(await listLibraryTool.run({ section: "assets", style: "paper" }, session()))).toMatch(/None match/);

    const b = await createVideo(ctx, { title: "Engine", styleId: "pixel-machine", size: "16:9" });
    const used = await useLibraryItemTool.run({ video: b.number, item: libRef }, session());
    expect(used.isError).toBeFalsy();
    expect(text(used)).toMatch(/Put "asset:ast_\w+" in the script/);

    const [s] = await startSoundUploads(ctx, [{ filename: "arcade.wav", contentType: "audio/wav", sizeBytes: 100, kind: "music", tags: ["chiptune"] }]);
    await storeCheckedUpload(ctx.env, "ws1", (await ctx.repo.assets.get(s!.fileId))!, wavBytes(2));
    const style = await getStyleTool.run({ style: "pixel-machine", parts: ["library", "assets"] }, session());
    expect(text(style)).toMatch(/## Library slice/);
    expect(text(style)).toContain(libRef);
    expect(text(style)).toContain(`library:${s!.id}`);
    expect(text(style)).toMatch(/upload_asset takes kind `svg`/);
    expect(text(style)).toMatch(/### Sound recipe/);
    expect((style.structuredContent as Structured).soundRecipeSchema).toBeTruthy();

    const sounds = await listLibraryTool.run({ section: "sounds", soundKind: "music", tags: ["chiptune"] }, session());
    expect(text(sounds)).toMatch(/\*\*arcade\*\* · music · 2\.0 s · chiptune/);

    const saved = await saveScriptTool.run(
      { video: b.number, script: pm.pixelMachineExample as unknown as Record<string, unknown>, allowErrors: true, sound: { music: { ref: `library:${s!.id}`, reason: "The owner's chiptune loop fits the pace." } } },
      session(),
    );
    expect(saved.isError).toBeFalsy();
    const d = await getVideo.run({ video: b.number }, session());
    expect(text(d)).toMatch(/Music: `asset:ast_\w+` "arcade" from library:snd_\w+: The owner's chiptune loop/);
  });
});
