/**
 * Minimal structured JSON logger usable in Electron main, Node tests and Deno Edge Functions.
 * Redacts values of keys that look like secrets so credentials never reach log files.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SECRET_KEY = /(secret|token|password|api[_-]?key|authorization|cookie|refresh)/i;

export interface LogRecord {
  ts: string;
  level: LogLevel;
  scope: string;
  msg: string;
  [key: string]: unknown;
}

export type LogSink = (record: LogRecord) => void;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_KEY.test(k) ? "[REDACTED]" : redact(v, depth + 1);
  }
  return out;
}

export interface Logger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  child(scope: string): Logger;
}

export function createLogger(
  scope: string,
  opts: { level?: LogLevel; sink?: LogSink; now?: () => Date } = {},
): Logger {
  const min = LEVEL_ORDER[opts.level ?? "info"];
  const sink: LogSink = opts.sink ?? ((r) => console.log(JSON.stringify(r)));
  const now = opts.now ?? (() => new Date());
  const emit = (level: LogLevel, msg: string, fields?: Record<string, unknown>) => {
    if (LEVEL_ORDER[level] < min) return;
    const safe = (fields ? redact(fields) : {}) as Record<string, unknown>;
    sink({ ...safe, ts: now().toISOString(), level, scope, msg });
  };
  return {
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (sub) => createLogger(`${scope}:${sub}`, opts),
  };
}
