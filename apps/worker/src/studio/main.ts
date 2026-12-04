#!/usr/bin/env -S npx tsx
// Open one video from the app in Remotion Studio, and push the edits made in
// Studio's props panel back to the app. Run `npm run studio -- --help`.
//
// Pull (get_preview_props) → download images and clips → write a session
// project → start Studio on it → watch its Root.tsx → push (save_script).

import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { watchFile, unwatchFile } from "node:fs";
import { copyFile, link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import net from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { scriptLines } from "@studio/video-spec";
import { DownloadCache } from "../cache";
import { loadDotenv } from "../config";
import { mapLimit } from "../jobs/context";
import { createLogger, errorMessage } from "../log";
import { appSide, getPreview, StudioMcp, type PreviewData } from "./app";
import { describeChange, sameJson, type Change } from "./spec-diff";
import { ENTRY_FILE, packageJson, readSpecFromRoot, renderRoot, sessionMedia, compositionIdFor } from "./session-files";
import { SpecSync, type PushResult, type SaveIssue } from "./sync";

const HELP = `Open a video from the app in Remotion Studio, tweak it there, and push the edits back.

Usage: npm run studio -- <video> [options]        <video>: its number (8 or "#8") or id

Options:
  --force          Push even when the script changed in the app since it was pulled (overwrites that change)
  --allow-errors   Save edits that break the style's rules as a draft (schema errors are always refused)
  --resume         Reopen the last session's unpushed edit instead of the app's version, and push it
  --port <n>       Studio port (default: the first free one from 3100)
  --no-open        Do not open a browser
  --verbose        Show Studio's own log
  --env-file <p>   Read settings from this file (default: apps/worker/.env)
  -h, --help       Show this help

Settings (environment or the env file):
  STUDIO_URL       The app, e.g. https://studio.example.com
  STUDIO_MCP_KEY   Your personal key: in the app, Settings → Connect Claude → Create personal key
  CACHE_DIR        Download cache (default: ~/.cache/shorts-studio)

Remotion is free for individuals and companies of up to 3 people; see https://www.remotion.dev/license.
`;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..");
const SESSIONS = path.resolve(HERE, "../../.studio-sessions");
const SESSION_MODULE = path.join(REPO, "packages/renderer-remotion/src/studio/session");
const DEBOUNCE_MS = 800;

// Terminal output -----------------------------------------------------------

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const dim = paint("2");
const green = paint("32");
const red = paint("31");
const yellow = paint("33");
const bold = paint("1");
const say = (s = "") => process.stdout.write(`${s}\n`);
const time = () => dim(new Date().toLocaleTimeString());
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function changeList(changes: Change[], max = 6): string {
  const lines = changes.slice(0, max).map((c) => `    ${describeChange(c)}`);
  if (changes.length > max) lines.push(`    … and ${changes.length - max} more`);
  return lines.join("\n");
}

function issueList(issues: SaveIssue[], max = 25): string {
  // Schema messages start with the dotted path ("scenes.1.title: …"); the location already says it.
  const text = (i: SaveIssue) => (i.path ? i.message.replace(/^[\w.]+: /, "") : i.message);
  const lines = issues.slice(0, max).map((i) => `    - ${i.severity === "error" ? "ERROR" : "warning"}${i.path ? ` at ${i.path}` : ""}: ${text(i)}`);
  if (issues.length > max) lines.push(`    … and ${issues.length - max} more`);
  return lines.join("\n");
}

/** Errors no draft can keep (save_script stores rule violations with allowErrors, never these). */
const undraftable = (issues: SaveIssue[]) => issues.some((i) => i.severity === "error" && (i.code.startsWith("schema.") || i.code === "style.unknown"));

// Session folder ----------------------------------------------------------------

type SessionState = { videoId: string; videoNumber: number; base: unknown; synced: unknown };

const sessionPaths = (n: number) => {
  const dir = path.join(SESSIONS, String(n));
  // src/Root.tsx is where Studio looks for the root file when a save does not say which file registers the composition.
  const src = path.join(dir, "src");
  return { dir, src, root: path.join(src, "Root.tsx"), state: path.join(dir, "session.json"), publicDir: path.join(dir, "public") };
};
type SessionPaths = ReturnType<typeof sessionPaths>;

/** Keep a spec that is not in the app in a timestamped file of the session folder; returns its path. */
async function saveUnpushed(p: SessionPaths, spec: unknown): Promise<string> {
  const file = path.join(p.dir, `unpushed-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await writeFile(file, `${JSON.stringify(spec, null, 2)}\n`);
  return file;
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** The previous session's edit that never reached the app, if any. */
async function unpushedEdit(p: SessionPaths, n: number, videoId: string): Promise<{ state: SessionState; local: unknown } | null> {
  const state = await readJson<SessionState>(p.state);
  if (!state || state.videoId !== videoId) return null;
  try {
    const local = readSpecFromRoot(await readFile(p.root, "utf8"), n);
    return sameJson(local, state.synced) ? null : { state, local };
  } catch {
    return null;
  }
}

async function linkOrCopy(src: string, dst: string) {
  await rm(dst, { force: true });
  await link(src, dst).catch(() => copyFile(src, dst));
}

async function downloadMedia(preview: PreviewData, publicDir: string, cacheDir: string, verbose: boolean) {
  const cache = new DownloadCache(cacheDir, createLogger({ level: verbose ? "debug" : "warn", scope: "download" }));
  const urls = [...Object.values(preview.props.assets), ...Object.values(preview.props.audio).map((a) => a.url)];
  await mkdir(publicDir, { recursive: true });
  const names = await mapLimit(urls, 4, async (url) => {
    const name = await cache.get(url);
    await linkOrCopy(path.join(cache.dir, name), path.join(publicDir, name));
    return name;
  });
  const files = new Map(urls.map((url, i) => [url, names[i]!]));
  return sessionMedia(preview.props, (url) => files.get(url)!);
}

async function writeSession(p: SessionPaths, preview: PreviewData, spec: unknown, media: ReturnType<typeof sessionMedia>) {
  const v = preview.video;
  await mkdir(p.src, { recursive: true });
  await writeFile(path.join(SESSIONS, ".gitignore"), "# Studio sessions written by `npm run studio`.\n*\n");
  await writeFile(path.join(p.dir, "package.json"), packageJson(v.number));
  await writeFile(path.join(p.src, "index.ts"), ENTRY_FILE);
  await writeFile(path.join(p.src, "media.json"), `${JSON.stringify(media, null, 2)}\n`);
  await writeRoot(p, preview, spec);
}

function writeRoot(p: SessionPaths, preview: PreviewData, spec: unknown) {
  const v = preview.video;
  const sessionModule = path.relative(p.src, SESSION_MODULE).split(path.sep).join("/");
  return writeFile(p.root, renderRoot({ videoNumber: v.number, title: v.title, styleId: v.style, styleVersion: v.styleVersion, sessionModule, spec }));
}

// Studio process ------------------------------------------------------------------

async function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, () => srv.close(() => resolve(true)));
  });
}

async function findPort(from: number): Promise<number> {
  for (let p = from; p < from + 100; p++) if (await portFree(p)) return p;
  throw new Error(`No free port between ${from} and ${from + 99}.`);
}

type Studio = { child: ChildProcess; events: NodeJS.EventEmitter };

/** Starts `remotion studio` on the session folder. `events` emits "listening" and "built" from its log. */
function startStudio(dir: string, port: number, opts: { open: boolean; verbose: boolean }): Studio {
  const pkg = createRequire(import.meta.url).resolve("@remotion/cli/package.json");
  const cli = path.join(path.dirname(pkg), "remotion-cli.js");
  const args = [cli, "studio", "src/index.ts", "--port", String(port), "--force-new", "--disable-git-source", ...(opts.open ? [] : ["--no-open"])];
  const child = spawn(process.execPath, args, {
    cwd: dir,
    stdio: ["ignore", "pipe", "pipe"],
    // Its own process group, so Ctrl+C reaches only this command, which stops Studio after the last push.
    detached: process.platform !== "win32",
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  const events = new EventEmitter();
  const relay = (stream: NodeJS.ReadableStream | null) => {
    if (!stream) return;
    createInterface({ input: stream }).on("line", (line) => {
      const plain = line.replace(/\x1b\[[0-9;]*m/g, "");
      if (/Server ready/i.test(plain)) events.emit("listening");
      if (/^Built in/i.test(plain.trim())) events.emit("built");
      if (opts.verbose || /\b(error|failed|cannot)\b/i.test(plain)) say(dim(`  studio │ ${plain}`));
    });
  };
  relay(child.stdout);
  relay(child.stderr);
  return { child, events };
}

function stopStudio(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  try {
    if (process.platform === "win32") child.kill();
    else process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill();
  }
}

/** Resolves once Studio has bundled the session (its log says "Built in …"), or its page answers. */
function waitForStudio({ child, events }: Studio, url: string, timeoutMs = 10 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (err?: Error) => {
      clearInterval(poll);
      clearTimeout(timeout);
      if (err) reject(err);
      else resolve();
    };
    events.once("listening", () => say(dim(`  Studio is listening at ${url}; bundling the compositions…`)));
    events.once("built", () => finish());
    child.once("exit", (code) => finish(new Error(`Studio exited with code ${code} before it was ready (run with --verbose to see why).`)));
    // Answers only once the first bundle is built.
    const poll = setInterval(() => {
      void fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok && finish(), () => {});
    }, 3000);
    const timeout = setTimeout(() => finish(new Error(`Studio was not ready at ${url} after ${timeoutMs / 60_000} minutes.`)), timeoutMs);
  });
}

// Main ------------------------------------------------------------------------------

async function main(): Promise<number> {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        force: { type: "boolean" },
        "allow-errors": { type: "boolean" },
        resume: { type: "boolean" },
        port: { type: "string" },
        "no-open": { type: "boolean" },
        verbose: { type: "boolean" },
        "env-file": { type: "string" },
      },
      strict: true,
    });
  } catch (err) {
    process.stderr.write(`${errorMessage(err)}\n\n${HELP}`);
    return 2;
  }
  if (args.values.help) {
    say(HELP);
    return 0;
  }
  const ref = args.positionals[0];
  if (!ref || args.positionals.length > 1) {
    process.stderr.write(`Name one video, e.g. npm run studio -- 8\n\n${HELP}`);
    return 2;
  }
  const port = args.values.port ? Number(args.values.port) : null;
  if (port !== null && !(Number.isInteger(port) && port > 0 && port < 65536)) {
    process.stderr.write(`--port must be a port number, got "${args.values.port}"\n`);
    return 2;
  }

  const envFile = args.values["env-file"] ?? path.resolve(HERE, "../../.env");
  if (!loadDotenv(envFile) && args.values["env-file"]) {
    process.stderr.write(`env file not found: ${envFile}\n`);
    return 2;
  }
  const studioUrl = (process.env.STUDIO_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.STUDIO_MCP_KEY ?? "").trim();
  if (!studioUrl || !key) {
    process.stderr.write(
      `${!studioUrl ? "STUDIO_URL" : "STUDIO_MCP_KEY"} is not set.\n` +
        "Set STUDIO_URL to the app's address and STUDIO_MCP_KEY to a personal key (in the app: Settings → Connect Claude → Create personal key),\n" +
        `in the environment or in ${envFile}.\n`,
    );
    return 2;
  }
  const cacheDir = path.resolve((process.env.CACHE_DIR ?? "").trim().replace(/^~(?=$|[\\/])/, homedir()) || path.join(homedir(), ".cache/shorts-studio"));
  const verbose = Boolean(args.values.verbose);

  // Pull ------------------------------------------------------------------------
  const mcp = new StudioMcp(studioUrl, key);
  say(`${dim("Pulling")} ${ref} ${dim(`from ${studioUrl}`)}`);
  const preview = await getPreview(mcp, ref);
  const v = preview.video;
  const spec = preview.props.spec;
  const lines = scriptLines(spec).length;
  const clips = Object.keys(preview.props.audio).length;
  say(`${green("✓")} ${bold(`#${v.number} ${v.title}`)} ${dim(`(${v.style} v${v.styleVersion}, ${v.size})`)}`);
  say(`  ${plural(spec.scenes.length, "scene")}, ${plural(lines, "line")} · ${plural(preview.images.length, "image")} · ${preview.silent ? "silent video" : `${clips}/${lines} voice clips`}`);
  if (!preview.silent && preview.linesWithoutClip.length) say(yellow(`  ${plural(preview.linesWithoutClip.length, "line")} without an up-to-date clip play silent, timed by reading pace: ${preview.linesWithoutClip.join(", ")}`));
  if (preview.missingImages.length) say(yellow(`  Not uploaded yet (shown blank): ${preview.missingImages.join(", ")}`));
  if (preview.images.length) say(dim(`  Images you can use in image.src: ${preview.images.map((i) => `${i.ref}${i.label ? ` (${i.label})` : ""}`).join(", ")}`));

  const p = sessionPaths(v.number);
  const media = await downloadMedia(preview, p.publicDir, cacheDir, verbose);
  say(`${green("✓")} Downloaded ${plural(Object.keys(media.assets).length, "image")} and ${plural(Object.keys(media.audio).length, "clip")} ${dim(`(cache: ${cacheDir})`)}`);

  // Session ---------------------------------------------------------------------
  const previous = await unpushedEdit(p, v.number, v.id);
  const resume = args.values.resume && previous ? previous : null;
  const local: unknown = resume ? resume.local : preview.props.spec;
  if (previous) {
    const backup = await saveUnpushed(p, previous.local);
    if (resume) {
      say(yellow(`  Resuming the last session's unpushed edit (copy: ${backup}).`));
    } else {
      say(yellow(`  The last session left an edit that never reached the app. Saved it to ${backup}`));
      say(yellow("  Opening the app's version. To reopen yours instead: add --resume."));
    }
  } else if (args.values.resume) {
    say(dim("  No unpushed edit from a previous session; opening the app's version."));
  }
  await writeSession(p, preview, local, media);
  const sync = new SpecSync(appSide(mcp, v.id), resume ? resume.state : { base: preview.props.spec }, {
    force: args.values.force,
    allowErrors: args.values["allow-errors"],
  });
  const saveState = () =>
    writeFile(p.state, `${JSON.stringify({ videoId: v.id, videoNumber: v.number, base: sync.baseSpec, synced: sync.syncedSpec } satisfies SessionState)}\n`);
  await saveState();

  // Studio ----------------------------------------------------------------------
  const studioPort = port ?? (await findPort(3100));
  if (port !== null && !(await portFree(port))) throw new Error(`Port ${port} is in use. Pick another with --port, or leave it out.`);
  say(`${dim("Starting Remotion Studio…")} ${dim("(the first start bundles the compositions; it takes a little while)")}`);
  const started = startStudio(p.dir, studioPort, { open: !args.values["no-open"], verbose });
  const studio = started.child;
  process.on("exit", () => stopStudio(studio));
  const studioUrlLocal = `http://localhost:${studioPort}/${compositionIdFor(v.number)}`;
  try {
    await waitForStudio(started, `http://localhost:${studioPort}/`);
  } catch (err) {
    stopStudio(studio);
    throw err;
  }
  say(`${green("✓")} Studio: ${bold(studioUrlLocal)}`);
  say(
    dim(
      `  Edit in the props panel on the right (scenes, lines, titles, image.src, theme). Each save is pushed to the app as #${v.number}.\n` +
        `  Commands: type "push" to retry, "force" to overwrite a newer app version, or press Ctrl+C to finish.`,
    ),
  );

  // Watch and push ----------------------------------------------------------------
  // The spec last read from Root.tsx. A file event that brings the same content
  // (Studio writing the file again, or our own write-back) is not pushed again;
  // "push", "force" and quitting always are.
  let lastLocal: unknown = local;
  let unreadable: string | null = null;

  const readLocal = async (): Promise<unknown | undefined> => {
    try {
      const s = readSpecFromRoot(await readFile(p.root, "utf8"), v.number);
      unreadable = null;
      return s;
    } catch (err) {
      const msg = errorMessage(err);
      if (unreadable !== msg) say(`${time()} ${yellow("!")} Root.tsx cannot be read right now (${msg}); waiting for the next save.`);
      unreadable = msg;
      return undefined;
    }
  };

  /** What happened, as terminal lines. What to do next is up to the caller. */
  const report = async (r: PushResult) => {
    switch (r.kind) {
      case "unchanged":
        return;
      case "already-in-app":
        say(`${time()} ${green("✓")} The app already has this version of #${v.number}.`);
        break;
      case "pushed":
        say(`${time()} ${green("✓")} Saved → pushed to the app as #${v.number} ${dim(`(${plural(r.changes.length, "change")})`)}`);
        if (r.changes.length) say(changeList(r.changes));
        say(dim(`    ${r.summary}`));
        if (r.issues.length) say(yellow(issueList(r.issues, 10)));
        if (r.normalized) {
          await writeRoot(p, preview, r.normalized);
          lastLocal = r.normalized;
          say(dim("    The app filled in fields (ids or defaults); Studio now shows the stored version."));
        }
        break;
      case "rejected":
        say(`${time()} ${red("✗")} Not pushed: the app refused the script.`);
        say(red(issueList(r.issues)));
        break;
      case "conflict":
        say(`${time()} ${red("✗")} Not pushed: #${v.number}'s script changed in the app since you opened it here:`);
        say(changeList(r.appChanges, 8));
        if (r.overlap.length) say(yellow(`    You changed the same field(s): ${r.overlap.join(", ")}`));
        break;
    }
    await saveState();
  };

  /** Push Root.tsx's spec. Returns the result (null: nothing read, or a repeat; "error": the call failed). */
  const pushLocal = async (opts: { force?: boolean; retry?: boolean } = {}): Promise<PushResult | "error" | null> => {
    const s = await readLocal();
    if (s === undefined) return null;
    const repeat = sameJson(s, lastLocal);
    lastLocal = s;
    if (repeat && !opts.force && !opts.retry) return null;
    try {
      const r = await sync.push(s, opts);
      await report(r);
      return r;
    } catch (err) {
      say(`${time()} ${red("✗")} Push failed: ${errorMessage(err)}`);
      return "error";
    }
  };

  /** While the session runs: push, then say how to go on. */
  const pushAndAdvise = async (opts: { force?: boolean; retry?: boolean } = {}) => {
    const r = await pushLocal(opts);
    if (r === "error") say(yellow('    Your edit is kept; it is pushed with your next save, when you type "push", or when you quit.'));
    else if (r?.kind === "rejected") {
      const draft = args.values["allow-errors"] || undraftable(r.issues) ? "" : " (or restart with --allow-errors to keep a draft that breaks the style's rules)";
      say(yellow(`    Your edit is kept in Studio. Fix the fields and save again${draft}.`));
    } else if (r?.kind === "conflict") {
      say(
        yellow(
          '    Your edit is kept. Type "force" + Enter to overwrite the app with it, or press Ctrl+C and run the command again\n' +
            "    to start from the app's version (your edit is saved to a file; --resume reopens it).",
        ),
      );
    }
  };

  let timer: NodeJS.Timeout | null = null;
  const onChange = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void pushAndAdvise();
    }, DEBOUNCE_MS);
  };
  // Polling survives editors and tools that replace the file instead of writing it.
  watchFile(p.root, { interval: 400 }, (cur, prev) => {
    if (cur.mtimeMs !== prev.mtimeMs) onChange();
  });
  if (sync.isPending(local)) void pushAndAdvise({ retry: true });

  if (process.stdin.isTTY || process.env.STUDIO_STDIN === "1") {
    createInterface({ input: process.stdin }).on("line", (line) => {
      const cmd = line.trim().toLowerCase();
      if (cmd === "force") void pushAndAdvise({ force: true });
      else if (cmd === "push") void pushAndAdvise({ retry: true });
      else if (cmd) say(dim('  Commands: "push", "force"; Ctrl+C to finish.'));
    });
  }

  // Finish --------------------------------------------------------------------------
  return new Promise<number>((resolve) => {
    let finishing = false;
    const finish = async (why: string) => {
      if (finishing) {
        say(red("Stopping now; unpushed edits stay in the session folder."));
        stopStudio(studio);
        resolve(130);
        return;
      }
      finishing = true;
      say(`\n${dim(why)}`);
      if (timer) clearTimeout(timer);
      unwatchFile(p.root);
      const r = await pushLocal({ retry: true });
      if (sync.isPending(lastLocal)) {
        const file = await saveUnpushed(p, lastLocal);
        say(yellow(`Your last edit is NOT in the app. It is saved in ${file}`));
        const how =
          r !== "error" && r?.kind === "conflict"
            ? "; add --force to overwrite the newer version in the app"
            : r !== "error" && r?.kind === "rejected"
              ? `, then fix the fields the app refused${undraftable(r.issues) ? "" : " (or add --allow-errors to keep it as a draft)"}`
              : "";
        say(yellow(`Run \`npm run studio -- ${v.number} --resume\` to reopen it${how}.`));
      } else {
        say(`${green("✓")} Everything you saved is in the app: ${v.link}`);
      }
      stopStudio(studio);
      resolve(0);
    };
    process.on("SIGINT", () => void finish("Finishing: pushing the last edit, then stopping Studio…"));
    process.on("SIGTERM", () => void finish("Finishing (SIGTERM)…"));
    studio.on("exit", (code, signal) => {
      if (!finishing) void finish(`Studio stopped (${signal ?? `code ${code}`}).`);
    });
  });
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`${red("✗")} ${errorMessage(err)}\n`);
    process.exit(1);
  },
);
