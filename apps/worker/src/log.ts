// One line per event: `<time> <LEVEL> [scope] message key=value ...`.
// Readable in a terminal and in journalctl, and still greppable by job id.

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";
export type LogFields = Record<string, unknown>;

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  child(scope: string): Logger;
}

export type LogSink = (line: string, level: Exclude<LogLevel, "silent">) => void;

const defaultSink: LogSink = (line, level) => {
  (level === "error" || level === "warn" ? process.stderr : process.stdout).write(line + "\n");
};

function formatValue(v: unknown): string {
  if (v instanceof Error) return JSON.stringify(v.message);
  if (typeof v === "string") return /^[\w.:/@+-]+$/.test(v) ? v : JSON.stringify(v);
  if (typeof v === "number" || typeof v === "boolean" || v === null || v === undefined) return String(v);
  return JSON.stringify(v);
}

export function createLogger(opts: { level?: LogLevel; sink?: LogSink; scope?: string } = {}): Logger {
  const level = opts.level ?? "info";
  const sink = opts.sink ?? defaultSink;
  const scope = opts.scope;
  const emit = (lvl: Exclude<LogLevel, "silent">, msg: string, fields?: LogFields) => {
    if (ORDER[lvl] < ORDER[level]) return;
    let line = `${new Date().toISOString()} ${lvl.toUpperCase().padEnd(5)} `;
    if (scope) line += `[${scope}] `;
    line += msg;
    if (fields) {
      for (const [k, v] of Object.entries(fields)) {
        if (v === undefined) continue;
        line += ` ${k}=${formatValue(v)}`;
      }
    }
    sink(line, lvl);
  };
  return {
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (s) => createLogger({ level, sink, scope: scope ? `${scope} ${s}` : s }),
  };
}

export const silentLogger: Logger = createLogger({ level: "silent" });

/** Error message including the `cause` chain (fetch hides ECONNREFUSED in cause). */
export function errorMessage(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  let msg = err.message;
  let cause: unknown = (err as { cause?: unknown }).cause;
  for (let i = 0; cause && i < 3; i++) {
    const c = cause as { message?: string; code?: string; cause?: unknown };
    const part = c.code && !(c.message ?? "").includes(c.code) ? `${c.code} ${c.message ?? ""}` : c.message ?? String(cause);
    if (part && !msg.includes(part.trim())) msg += `: ${part.trim()}`;
    cause = c.cause;
  }
  return msg;
}
