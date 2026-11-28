import { describe, expect, it } from "vitest";
import { signBlobUrl, verifyBlobUrl } from "./blob";

const env = { APP_URL: "https://studio.example.com/", BETTER_AUTH_SECRET: "s".repeat(32) };

describe("signed blob links", () => {
  it("round-trips and rejects tampering, wrong op and expiry", async () => {
    const url = new URL(await signBlobUrl(env, "get", "ws1", "ast_1", 60));
    expect(url.pathname).toBe("/api/blob/ws1/ast_1");
    expect(await verifyBlobUrl(env.BETTER_AUTH_SECRET, "get", "ws1", "ast_1", url.searchParams)).toBe(true);
    expect(await verifyBlobUrl(env.BETTER_AUTH_SECRET, "put", "ws1", "ast_1", url.searchParams)).toBe(false);
    expect(await verifyBlobUrl(env.BETTER_AUTH_SECRET, "get", "ws2", "ast_1", url.searchParams)).toBe(false);
    expect(await verifyBlobUrl("other".repeat(8), "get", "ws1", "ast_1", url.searchParams)).toBe(false);
    const garbled = new URLSearchParams(url.searchParams);
    garbled.set("sig", `${garbled.get("sig")}'`);
    expect(await verifyBlobUrl(env.BETTER_AUTH_SECRET, "get", "ws1", "ast_1", garbled)).toBe(false);
    const expired = new URL(await signBlobUrl(env, "get", "ws1", "ast_1", -1));
    expect(await verifyBlobUrl(env.BETTER_AUTH_SECRET, "get", "ws1", "ast_1", expired.searchParams)).toBe(false);
  });
});
