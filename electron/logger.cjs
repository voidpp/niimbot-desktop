// Main-process log file: JSON lines in the OS log folder
// (macOS ~/Library/Logs/<app>, Windows %APPDATA%\<app>\logs, Linux ~/.config/<app>/logs).
// Both processes write here: the renderer forwards its entries over IPC.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const MAX_BYTES = 2 * 1024 * 1024; // rotate to .1 at 2 MB, keep one old file
let file = null;

function logFile() {
  if (!file) {
    const dir = app.getPath("logs");
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, "niimbot-desktop.log");
  }
  return file;
}

function safe(value) {
  try {
    return JSON.parse(
      JSON.stringify(value, (_k, v) => {
        if (typeof v === "bigint") return v.toString();
        if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack };
        return v;
      }),
    );
  } catch {
    return String(value);
  }
}

/** Append one entry. `src` is "main" or "renderer". Never throws. */
function write(src, level, scope, msg, data) {
  const entry = { t: new Date().toISOString(), src, level, scope, msg };
  if (data !== undefined) entry.data = safe(data);
  try {
    const f = logFile();
    try {
      if (fs.statSync(f).size > MAX_BYTES) fs.renameSync(f, f + ".1");
    } catch {
      /* no file yet */
    }
    fs.appendFileSync(f, JSON.stringify(entry) + "\n");
  } catch {
    /* disk full or no permission: logging must never break the app */
  }
  if (src === "main") {
    const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
    out(`[${scope}] ${msg}`, data === undefined ? "" : entry.data);
  }
}

function log(scope) {
  return {
    debug: (m, d) => write("main", "debug", scope, m, d),
    info: (m, d) => write("main", "info", scope, m, d),
    warn: (m, d) => write("main", "warn", scope, m, d),
    error: (m, d) => write("main", "error", scope, m, d),
  };
}

/** Log file contents (previous rotation first), as parsed entries; unparseable lines kept as text. */
function readLogs(maxEntries = 5000) {
  const lines = [];
  for (const f of [logFile() + ".1", logFile()]) {
    try {
      lines.push(...fs.readFileSync(f, "utf8").split("\n").filter(Boolean));
    } catch {
      /* missing */
    }
  }
  return lines.slice(-maxEntries).map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return l;
    }
  });
}

module.exports = { write, log, readLogs, logFile };
