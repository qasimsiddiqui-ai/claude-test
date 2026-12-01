// Pushing Studio edits back to the app. One SpecSync per session: it knows the
// spec the session started from (`base`, the app's version at the last pull or
// push) and the local spec that was last in sync, refuses to overwrite a newer
// app version unless forced, and never drops a local edit: a rejected or
// refused push keeps the edit pending until the next save, --force or exit.

import { checkConflict, diffSpecs, sameJson, type Change } from "./spec-diff";

/** One validation problem, as save_script reports it in its structured result. */
export type SaveIssue = { severity: "error" | "warning"; code: string; message: string; path?: string };

/** save_script's answer: `summary` is the first line of its text. */
export type SaveResult = { saved: boolean; summary: string; issues: SaveIssue[] };

/** The app, as the session sees it (implemented over MCP in app.ts). */
export interface AppSide {
  /** The app's current spec of the video. */
  fetchSpec(): Promise<unknown>;
  /** save_script: `saved` false when validation refused it. */
  saveSpec(spec: unknown, opts: { allowErrors: boolean }): Promise<SaveResult>;
}

export type PushResult =
  /** The local spec has nothing new since the last sync. */
  | { kind: "unchanged" }
  /** The app already had exactly this version (someone pushed the same). */
  | { kind: "already-in-app" }
  | { kind: "pushed"; changes: Change[]; summary: string; issues: SaveIssue[]; normalized: unknown | null }
  | { kind: "rejected"; summary: string; issues: SaveIssue[] }
  | { kind: "conflict"; appChanges: Change[]; overlap: string[] };

export class SpecSync {
  private base: unknown;
  private synced: unknown;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly app: AppSide,
    init: { base: unknown; synced?: unknown },
    private readonly opts: { allowErrors?: boolean; force?: boolean } = {},
  ) {
    this.base = init.base;
    this.synced = init.synced ?? init.base;
  }

  /** The app's spec as of the last pull or push. */
  get baseSpec() {
    return this.base;
  }

  /** The local spec last known to be in the app. */
  get syncedSpec() {
    return this.synced;
  }

  /** Does `local` hold edits the app does not have yet? */
  isPending(local: unknown) {
    return !sameJson(local, this.synced);
  }

  /** Push `local` (one push at a time, in order). `force` overrides a conflict for this push. */
  push(local: unknown, opts: { force?: boolean } = {}): Promise<PushResult> {
    const run = this.chain.then(() => this.pushNow(local, opts.force ?? this.opts.force ?? false));
    this.chain = run.catch(() => {});
    return run;
  }

  private async pushNow(local: unknown, force: boolean): Promise<PushResult> {
    if (!this.isPending(local)) return { kind: "unchanged" };
    const app = await this.app.fetchSpec();
    const conflict = checkConflict({ base: this.base, app, local });
    if (conflict.status === "same") {
      this.base = app;
      this.synced = local;
      return { kind: "already-in-app" };
    }
    if (conflict.status === "conflict" && !force) return { kind: "conflict", appChanges: conflict.appChanges, overlap: conflict.overlap };

    const changes = diffSpecs(conflict.status === "conflict" ? app : this.base, local);
    const r = await this.app.saveSpec(local, { allowErrors: this.opts.allowErrors ?? false });
    if (!r.saved) return { kind: "rejected", summary: r.summary, issues: r.issues };

    // The app stores the spec as its format parses it (defaults, filled ids).
    // When that differs from the local file, the caller writes it back.
    const stored = await this.app.fetchSpec();
    this.base = this.synced = stored;
    return { kind: "pushed", changes, summary: r.summary, issues: r.issues, normalized: sameJson(stored, local) ? null : stored };
  }
}
