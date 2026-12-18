// Electron main process: window, and device pickers for Web Bluetooth / Web Serial.
// Chromium would normally show its own picker; Electron hands the device list to us instead,
// so we forward it to the renderer, which shows its own dialog and sends back the choice.
const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, net, shell } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const logger = require("./logger.cjs");

const L = logger.log("main");
process.on("uncaughtException", (err) => L.error("uncaught exception", err));
process.on("unhandledRejection", (reason) => L.error("unhandled rejection", reason));

if (process.platform === "linux") {
  // Web Bluetooth is still behind this switch on Linux builds of Chromium.
  app.commandLine.appendSwitch("enable-experimental-web-platform-features");
}

/** @type {BrowserWindow | null} */
let win = null;
let pendingBluetooth = null; // callback(deviceId)
let pendingSerial = null; // callback(portId)
let lastBtNames = "";

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    title: "Niimbot Desktop",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#16181d" : "#eceef2",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const ses = win.webContents.session;
  L.info("window created", { devServer: !!process.env.VITE_DEV_SERVER_URL });

  win.webContents.on("render-process-gone", (_e, details) => L.error("renderer process gone", details));
  win.webContents.on("unresponsive", () => L.warn("renderer unresponsive"));
  win.webContents.on("responsive", () => L.info("renderer responsive again"));
  win.webContents.on("did-fail-load", (_e, code, desc, url) => L.error("page failed to load", { code, desc, url }));

  // --- Bluetooth: event fires repeatedly while scanning, with the growing list.
  win.webContents.on("select-bluetooth-device", (event, devices, callback) => {
    event.preventDefault();
    // Fires again for every scan update, each time with a fresh callback for the same
    // request: just keep the latest one. Calling an older one with "" would cancel the scan.
    if (!pendingBluetooth) L.info("bluetooth scan started");
    pendingBluetooth = callback;
    const names = devices.map((d) => d.deviceName || "?").join(", ");
    if (names !== lastBtNames) L.debug("bluetooth devices", { count: devices.length, names });
    lastBtNames = names;
    win.webContents.send(
      "bt-devices",
      devices.map((d) => ({ id: d.deviceId, name: d.deviceName || "?" })),
    );
  });

  // --- Serial
  ses.on("select-serial-port", (event, ports, _wc, callback) => {
    event.preventDefault();
    pendingSerial = callback;
    L.info("serial ports", ports.map((p) => ({ name: p.displayName || p.portName, port: p.portName, vid: p.vendorId, pid: p.productId })));
    win.webContents.send(
      "serial-ports",
      ports.map((p) => ({
        id: p.portId,
        name: p.displayName || p.portName,
        detail: [p.portName, p.vendorId && `VID ${p.vendorId}`, p.productId && `PID ${p.productId}`]
          .filter(Boolean)
          .join(" · "),
      })),
    );
  });
  ses.on("serial-port-added", () => win?.webContents.send("serial-ports-changed"));
  ses.on("serial-port-removed", () => win?.webContents.send("serial-ports-changed"));

  // Devices, plus the Local Font Access API so the text tool can list installed fonts.
  const allowed = ["serial", "bluetooth", "local-fonts", "clipboard-sanitized-write"];
  ses.setPermissionCheckHandler((_wc, permission) => allowed.includes(permission));
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.includes(permission)));
  ses.setDevicePermissionHandler((d) => d.deviceType === "serial" || d.deviceType === "bluetooth");

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
  win.on("closed", () => (win = null));
}

ipcMain.on("bt-select", (_e, id) => {
  L.info(id ? "bluetooth device selected" : "bluetooth scan cancelled");
  lastBtNames = "";
  if (pendingBluetooth) {
    pendingBluetooth(id || "");
    pendingBluetooth = null;
  }
});
ipcMain.on("serial-select", (_e, id) => {
  L.info(id ? "serial port selected" : "serial selection cancelled");
  if (pendingSerial) {
    pendingSerial(id || "");
    pendingSerial = null;
  }
});

// Label rolls: the B1 reports only the roll's barcode, not its size. The official app looks the
// barcode up in NIIMBOT's cloud; we do the same (main process, so no CORS in the way).
ipcMain.handle("label-lookup", async (_e, barcode) => {
  const LL = logger.log("label-lookup");
  if (typeof barcode !== "string" || !/^[\w-]{1,64}$/.test(barcode)) {
    LL.warn("rejected barcode", { barcode });
    return null;
  }
  LL.info("request", { barcode });
  try {
    const res = await net.fetch("https://print.niimbot.com/api/template/getCloudTemplateByOneCode", {
      method: "POST",
      headers: { "Content-Type": "application/json", "niimbot-user-agent": "AppVersionName/999.0.0" },
      body: JSON.stringify({ oneCode: barcode }),
      signal: AbortSignal.timeout(10000),
    });
    const json = await res.json();
    const d = json?.data;
    LL.info("response", { http: res.status, code: json?.code, message: json?.message, width: d?.width, height: d?.height, rotate: d?.rotate, paperType: d?.paperType, name: d?.name });
    if (json?.code !== 1 || !d || !(d.width > 0) || !(d.height > 0)) return null;
    return { width: Number(d.width), height: Number(d.height), rotate: Number(d.rotate) || 0, name: String(d.name ?? ""), paperType: Number(d.paperType) || 0 };
  } catch (err) {
    LL.error("failed", err);
    return null;
  }
});

// --- Logging and diagnostics
ipcMain.on("log", (_e, entry) => {
  if (entry && typeof entry === "object") logger.write("renderer", entry.level, entry.scope, entry.msg, entry.data);
});

/** System and app facts for the diagnostics report. */
function mainReport() {
  return {
    app: { name: app.getName(), version: app.getVersion(), packaged: app.isPackaged, path: app.getAppPath() },
    versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, v8: process.versions.v8 },
    os: {
      platform: process.platform,
      arch: process.arch,
      release: os.release(),
      version: typeof os.version === "function" ? os.version() : undefined,
      locale: app.getLocale(),
      preferredLanguages: app.getPreferredSystemLanguages?.(),
      darkMode: nativeTheme.shouldUseDarkColors,
      memoryMB: Math.round(os.totalmem() / 1048576),
    },
    logFile: logger.logFile(),
    mainLog: logger.readLogs(),
  };
}

function reportJson(rendererReport) {
  const text = JSON.stringify({ format: "niimbot-desktop-diagnostics/1", generatedAt: new Date().toISOString(), ...mainReport(), renderer: rendererReport }, null, 2);
  // Don't leak the user's account name through paths: replace the home folder with "~",
  // both as written and JSON-escaped (Windows backslashes).
  const home = os.homedir();
  return home.length > 1 ? text.split(JSON.stringify(home).slice(1, -1)).join("~").split(home).join("~") : text;
}

ipcMain.handle("diag-save", async (_e, rendererReport) => {
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath("desktop"), `niimbot-diagnostics-${stamp}.json`),
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, reportJson(rendererReport));
  L.info("diagnostics saved", { filePath });
  shell.showItemInFolder(filePath);
  return filePath;
});

ipcMain.handle("diag-copy", (_e, rendererReport) => {
  const text = reportJson(rendererReport);
  clipboard.writeText(text);
  L.info("diagnostics copied", { bytes: text.length });
  return text.length;
});

ipcMain.handle("open-logs", () => shell.openPath(path.dirname(logger.logFile())));

app.whenReady().then(() => {
  L.info("app start", { version: app.getVersion(), electron: process.versions.electron, platform: process.platform, release: os.release(), locale: app.getLocale() });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
