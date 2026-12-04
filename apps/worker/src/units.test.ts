import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError, StudioApi } from "./api";
import { cacheKey } from "./cache";
import { applyChromiumLibPath, ConfigError, parseDotenv, readConfig } from "./config";
import { silentLogger } from "./log";
import { startStaticServer } from "./static-server";
import { FakeStudio } from "./test/fake-studio";
import { tempDir } from "./test/helpers";
import { wavDurationMs } from "./tts/types";

describe("config", () => {
  it("parses .env text", () => {
    expect(parseDotenv(`# c\nA=1\nexport B="two words"\nC='x # y'\nD=plain # comment\n\nbad line`)).toEqual({
      A: "1",
      B: "two words",
      C: "x # y",
      D: "plain",
    });
  });
  it("applies defaults and validates", () => {
    const c = readConfig({ STUDIO_URL: "https://s.example.com/", STUDIO_API_KEY: "k" });
    expect(c.studioUrl).toBe("https://s.example.com");
    expect(c.jobTypes).toEqual(["tts", "stills", "render", "asset_still"]);
    expect(c.ttsUrl).toBe("http://127.0.0.1:8765");
    expect(c.ttsProvider).toBe("http");
    expect(c.cacheDir).toMatch(/shorts-studio$/);
    expect(() => readConfig({ STUDIO_API_KEY: "k" })).toThrow(ConfigError);
    expect(() => readConfig({ STUDIO_URL: "nope", STUDIO_API_KEY: "k" })).toThrow(/not a valid URL/);
    expect(() => readConfig({ STUDIO_URL: "https://x", STUDIO_API_KEY: "k", WORKER_JOB_TYPES: "tts,video" })).toThrow(/video/);
    expect(() => readConfig({ STUDIO_URL: "https://x", STUDIO_API_KEY: "k", RENDER_CONCURRENCY: "0" })).toThrow(/positive/);
  });
  it("prepends CHROMIUM_LIB_PATH once", () => {
    if (process.platform === "win32") return;
    const env: NodeJS.ProcessEnv = { LD_LIBRARY_PATH: "/a" };
    applyChromiumLibPath("/libs", env);
    applyChromiumLibPath("/libs", env);
    expect(env.LD_LIBRARY_PATH).toBe("/libs:/a");
  });
});

describe("cacheKey", () => {
  it("ignores the query string (signature) but not the path", () => {
    expect(cacheKey("https://r2.example.com/a/b.png?X-Sig=1")).toBe(cacheKey("https://r2.example.com/a/b.png?X-Sig=2"));
    expect(cacheKey("https://r2.example.com/a/b.png")).not.toBe(cacheKey("https://r2.example.com/a/c.png"));
  });
});

describe("wavDurationMs", () => {
  it("reads the duration from a PCM header", () => {
    const sr = 24000;
    const data = sr * 2; // 1 s of 16-bit mono
    const buf = Buffer.alloc(44 + data);
    buf.write("RIFF", 0, "latin1");
    buf.writeUInt32LE(36 + data, 4);
    buf.write("WAVE", 8, "latin1");
    buf.write("fmt ", 12, "latin1");
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sr, 24);
    buf.writeUInt32LE(sr * 2, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write("data", 36, "latin1");
    buf.writeUInt32LE(data, 40);
    expect(wavDurationMs(buf)).toBe(1000);
    expect(wavDurationMs(Buffer.from("not a wav file at all, definitely not one, no"))).toBeNull();
  });
});

describe("static server", () => {
  let dir: string;
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("serves files with CORS and byte ranges, and nothing outside its root", async () => {
    dir = await tempDir();
    await mkdir(path.join(dir, "root"));
    await writeFile(path.join(dir, "root", "a.m4a"), "0123456789");
    await writeFile(path.join(dir, "secret.txt"), "no");
    const s = await startStaticServer(path.join(dir, "root"));
    try {
      const full = await fetch(s.urlFor("a.m4a"));
      expect(full.status).toBe(200);
      expect(full.headers.get("content-type")).toBe("audio/mp4");
      expect(full.headers.get("access-control-allow-origin")).toBe("*");
      expect(await full.text()).toBe("0123456789");
      const part = await fetch(s.urlFor("a.m4a"), { headers: { Range: "bytes=2-4" } });
      expect(part.status).toBe(206);
      expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
      expect(await part.text()).toBe("234");
      const suffix = await fetch(s.urlFor("a.m4a"), { headers: { Range: "bytes=-3" } });
      expect(await suffix.text()).toBe("789");
      const bad = await fetch(s.urlFor("a.m4a"), { headers: { Range: "bytes=20-" } });
      expect(bad.status).toBe(416);
      expect((await fetch(`${s.baseUrl}/..%2Fsecret.txt`)).status).toBe(404);
      expect((await fetch(`${s.baseUrl}/missing.png`)).status).toBe(404);
    } finally {
      await s.close();
    }
  });
});

describe("StudioApi", () => {
  let studio: FakeStudio;
  afterEach(() => studio.close());

  const api = (key = "test-key") =>
    new StudioApi({ baseUrl: studio.url, apiKey: key, workerName: "pc", log: silentLogger, retry: { baseMs: 5, maxMs: 10 } });

  it("sends auth headers and validates responses", async () => {
    studio = await new FakeStudio().start();
    expect(await api().claim({ types: ["tts"] })).toEqual({ job: null });
  });

  it("does not retry 4xx", async () => {
    studio = await new FakeStudio().start();
    const err = await api("wrong").claim({ types: ["tts"] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).message).toMatch(/STUDIO_API_KEY/);
    expect(studio.callsTo(/claim/)).toHaveLength(1);
  });

  it("retries 5xx up to the attempt limit", async () => {
    studio = await new FakeStudio().start();
    studio.failNext(/claim/, 10, 500);
    const err = await api().claim({ types: ["tts"] }, { attempts: 3 }).catch((e: unknown) => e);
    expect((err as ApiError).status).toBe(500);
    expect(studio.callsTo(/claim/)).toHaveLength(3);
  });
});
