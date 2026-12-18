// Logging for bug reports.
//
// - log(scope).info/warn/... keeps entries in a ring buffer and forwards them to the main
//   process, which appends them to a log file on disk (survives crashes and restarts).
// - tracePacket() keeps the raw printer protocol traffic (hex) in a separate, larger ring
//   buffer. It stays in memory only: it is too chatty for the log file.
// - Uncaught errors, unhandled rejections and console.warn/error from libraries are captured.

export type Level = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  t: string;
  level: Level;
  scope: string;
  msg: string;
  data?: unknown;
}

export interface TraceEntry {
  t: string;
  dir: "tx" | "rx";
  len: number;
  hex: string;
}

const MAX_ENTRIES = 3000;
const MAX_TRACE = 4000;
const MAX_TRACE_BYTES = 96; // image rows are long; the header is what matters
const MAX_STRING = 2000;

const entries: LogEntry[] = [];
const trace: TraceEntry[] = [];
const startedAt = new Date().toISOString();

type Forward = (e: LogEntry) => void;
let forward: Forward | null = null;
let inConsoleHook = false;

/** Hand entries to the main process (set once the preload bridge is known). */
export function setLogForwarder(fn: Forward | null) {
  forward = fn;
}

/** Make arbitrary values JSON-safe and bounded (errors, bigints, typed arrays, long strings). */
export function sanitize(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return value.length > MAX_STRING ? value.slice(0, MAX_STRING) + `…(${value.length})` : value;
  if (typeof value !== "object") return value;
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack?.split("\n").slice(0, 8).join("\n") };
  if (value instanceof Uint8Array || value instanceof DataView) {
    const bytes = value instanceof DataView ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : value;
    return { bytes: bytes.length, hex: hex(bytes, 64) };
  }
  if (depth > 5) return "…";
  if (Array.isArray(value)) return value.slice(0, 200).map((v) => sanitize(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "function") continue;
    out[k] = sanitize(v, depth + 1);
  }
  return out;
}

export function hex(bytes: Uint8Array, max = MAX_TRACE_BYTES): string {
  const n = Math.min(bytes.length, max);
  let s = "";
  for (let i = 0; i < n; i++) s += (i ? " " : "") + bytes[i].toString(16).padStart(2, "0");
  return bytes.length > max ? s + ` …(+${bytes.length - max})` : s;
}

function push(level: Level, scope: string, msg: string, data?: unknown) {
  const e: LogEntry = { t: new Date().toISOString(), level, scope, msg };
  if (data !== undefined) e.data = sanitize(data);
  entries.push(e);
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  try {
    forward?.(e);
  } catch {
    /* main process gone; the in-memory buffer still has it */
  }
  // Mirror to devtools, without feeding our own console hook.
  inConsoleHook = true;
  try {
    const fn = level === "error" ? console.error : level === "warn" ? console.warn : level === "debug" ? console.debug : console.info;
    data === undefined ? fn(`[${scope}] ${msg}`) : fn(`[${scope}] ${msg}`, data);
  } finally {
    inConsoleHook = false;
  }
}

export interface Logger {
  debug(msg: string, data?: unknown): void;
  info(msg: string, data?: unknown): void;
  warn(msg: string, data?: unknown): void;
  error(msg: string, data?: unknown): void;
}

export function log(scope: string): Logger {
  return {
    debug: (m, d) => push("debug", scope, m, d),
    info: (m, d) => push("info", scope, m, d),
    warn: (m, d) => push("warn", scope, m, d),
    error: (m, d) => push("error", scope, m, d),
  };
}

export function tracePacket(dir: "tx" | "rx", bytes: Uint8Array) {
  trace.push({ t: new Date().toISOString(), dir, len: bytes.length, hex: hex(bytes) });
  if (trace.length > MAX_TRACE) trace.splice(0, trace.length - MAX_TRACE);
}

/** Everything the renderer has collected, for the diagnostics report. */
export function logSnapshot() {
  return { sessionStartedAt: startedAt, entries: [...entries], packetTrace: [...trace] };
}

/** Capture uncaught errors and library console output. Call once at startup. */
export function installGlobalHandlers() {
  const L = log("global");
  window.addEventListener("error", (e) => L.error("uncaught error", { message: e.message, source: `${e.filename}:${e.lineno}:${e.colno}`, error: e.error }));
  window.addEventListener("unhandledrejection", (e) => L.error("unhandled promise rejection", e.reason));
  for (const level of ["warn", "error"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      orig(...args);
      if (inConsoleHook) return;
      const [first, ...rest] = args;
      const msg = typeof first === "string" ? first : first instanceof Error ? `${first.name}: ${first.message}` : "console output";
      push(level, "console", msg, rest.length ? rest : typeof first === "string" ? undefined : first);
    };
  }
}
