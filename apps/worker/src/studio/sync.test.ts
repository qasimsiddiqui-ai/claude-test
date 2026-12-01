import { describe, expect, it } from "vitest";
import { SpecSync, type AppSide } from "./sync";

type Spec = { title: string; scenes: { id: string; text: string }[]; theme?: string };
const spec = (): Spec => ({ title: "T", scenes: [{ id: "s1", text: "a" }, { id: "s2", text: "b" }] });

const EMPTY = { severity: "error" as const, code: "schema.too_small", message: "empty", path: "scenes[1].text" };

/** An app that validates like save_script: empty texts are refused; it fills a default theme. */
class FakeApp implements AppSide {
  stored: Spec = spec();
  saves: { spec: unknown; allowErrors: boolean }[] = [];
  async fetchSpec() {
    return structuredClone(this.stored);
  }
  async saveSpec(s: unknown, opts: { allowErrors: boolean }) {
    this.saves.push({ spec: s, allowErrors: opts.allowErrors });
    const sp = structuredClone(s) as Spec;
    if (sp.scenes.some((x) => !x.text)) return { saved: false, summary: "Not saved", issues: [EMPTY] };
    this.stored = { ...sp, theme: sp.theme ?? "dark" };
    return { saved: true, summary: "Saved the script on #8", issues: [] };
  }
}

const edit = (f: (s: Spec) => void, from: Spec = spec()) => {
  const s = structuredClone(from);
  f(s);
  return s;
};

describe("SpecSync", () => {
  it("pushes a local edit and reports what changed", async () => {
    const app = new FakeApp();
    app.stored.theme = "dark";
    const base = await app.fetchSpec();
    const sync = new SpecSync(app, { base });
    const local = edit((s) => (s.scenes[1]!.text = "B"), base);
    const r = await sync.push(local);
    expect(r).toMatchObject({ kind: "pushed", normalized: null, changes: [{ path: "scenes[1].text", kind: "changed", before: "b", after: "B" }] });
    expect(app.stored.scenes[1]!.text).toBe("B");
    expect(sync.isPending(local)).toBe(false);
  });

  it("does nothing when Studio saved without a change", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() });
    expect(await sync.push(spec())).toEqual({ kind: "unchanged" });
    expect(app.saves).toHaveLength(0);
  });

  it("hands back the app's normalised spec when it differs from the local one", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() });
    const r = await sync.push(edit((s) => (s.title = "New")));
    expect(r.kind).toBe("pushed");
    expect(r.kind === "pushed" && r.normalized).toEqual({ ...edit((s) => (s.title = "New")), theme: "dark" });
    // Writing it back to Studio is not a new edit.
    expect(sync.isPending({ ...edit((s) => (s.title = "New")), theme: "dark" })).toBe(false);
  });

  it("keeps a rejected edit pending, then pushes the fixed one", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() });
    const bad = edit((s) => (s.scenes[1]!.text = ""));
    expect(await sync.push(bad)).toEqual({ kind: "rejected", summary: "Not saved", issues: [EMPTY] });
    expect(sync.isPending(bad)).toBe(true);
    expect(app.stored).toEqual(spec());
    expect((await sync.push(edit((s) => (s.scenes[1]!.text = "fixed")))).kind).toBe("pushed");
  });

  it("refuses to overwrite a change made in the app since the pull, unless forced", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() });
    app.stored = edit((s) => (s.scenes[0]!.text = "theirs"));
    const local = edit((s) => (s.scenes[0]!.text = "mine"));
    const r = await sync.push(local);
    expect(r).toEqual({
      kind: "conflict",
      appChanges: [{ path: "scenes[0].text", kind: "changed", before: "a", after: "theirs" }],
      overlap: ["scenes[0].text"],
    });
    expect(app.saves).toHaveLength(0);
    expect(sync.isPending(local)).toBe(true);

    const forced = await sync.push(local, { force: true });
    expect(forced).toMatchObject({ kind: "pushed", changes: [{ path: "scenes[0].text", before: "theirs", after: "mine" }] });
    expect(app.stored.scenes[0]!.text).toBe("mine");
  });

  it("pushes over a conflict when the session was started with --force", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() }, { force: true, allowErrors: true });
    app.stored = edit((s) => (s.title = "theirs"));
    expect((await sync.push(edit((s) => (s.title = "mine")))).kind).toBe("pushed");
    expect(app.saves[0]!.allowErrors).toBe(true);
  });

  it("treats an app that already has the local version as in sync", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() });
    const local = edit((s) => (s.title = "same"));
    app.stored = structuredClone(local);
    expect(await sync.push(local)).toEqual({ kind: "already-in-app" });
    expect(sync.isPending(local)).toBe(false);
  });

  it("runs pushes one at a time, in order", async () => {
    const app = new FakeApp();
    const sync = new SpecSync(app, { base: spec() });
    const [a, b] = await Promise.all([sync.push(edit((s) => (s.title = "1"))), sync.push(edit((s) => (s.title = "2")))]);
    expect(a.kind).toBe("pushed");
    // The second push started from the first one's result, so it is no conflict.
    expect(b.kind).toBe("pushed");
    expect(app.stored.title).toBe("2");
  });

  it("starts from a previous session's unpushed edit", async () => {
    const app = new FakeApp();
    const local = edit((s) => (s.title = "from last time"));
    const sync = new SpecSync(app, { base: spec(), synced: spec() });
    expect(sync.isPending(local)).toBe(true);
    expect((await sync.push(local)).kind).toBe("pushed");
  });
});
