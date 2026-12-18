// Electron main process: window, and device pickers for Web Bluetooth / Web Serial.
// Chromium would normally show its own picker; Electron hands the device list to us instead,
// so we forward it to the renderer, which shows its own dialog and sends back the choice.
const { app, BrowserWindow, ipcMain, nativeTheme, net } = require("electron");
const path = require("node:path");

if (process.platform === "linux") {
  // Web Bluetooth is still behind this switch on Linux builds of Chromium.
  app.commandLine.appendSwitch("enable-experimental-web-platform-features");
}

/** @type {BrowserWindow | null} */
let win = null;
let pendingBluetooth = null; // callback(deviceId)
let pendingSerial = null; // callback(portId)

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

  // --- Bluetooth: event fires repeatedly while scanning, with the growing list.
  win.webContents.on("select-bluetooth-device", (event, devices, callback) => {
    event.preventDefault();
    // Fires again for every scan update, each time with a fresh callback for the same
    // request: just keep the latest one. Calling an older one with "" would cancel the scan.
    pendingBluetooth = callback;
    win.webContents.send(
      "bt-devices",
      devices.map((d) => ({ id: d.deviceId, name: d.deviceName || "?" })),
    );
  });

  // --- Serial
  ses.on("select-serial-port", (event, ports, _wc, callback) => {
    event.preventDefault();
    pendingSerial = callback;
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
  if (pendingBluetooth) {
    pendingBluetooth(id || "");
    pendingBluetooth = null;
  }
});
ipcMain.on("serial-select", (_e, id) => {
  if (pendingSerial) {
    pendingSerial(id || "");
    pendingSerial = null;
  }
});

// Label rolls: the B1 reports only the roll's barcode, not its size. The official app looks the
// barcode up in NIIMBOT's cloud; we do the same (main process, so no CORS in the way).
ipcMain.handle("label-lookup", async (_e, barcode) => {
  if (typeof barcode !== "string" || !/^[\w-]{1,64}$/.test(barcode)) return null;
  try {
    const res = await net.fetch("https://print.niimbot.com/api/template/getCloudTemplateByOneCode", {
      method: "POST",
      headers: { "Content-Type": "application/json", "niimbot-user-agent": "AppVersionName/999.0.0" },
      body: JSON.stringify({ oneCode: barcode }),
      signal: AbortSignal.timeout(10000),
    });
    const json = await res.json();
    const d = json?.data;
    if (json?.code !== 1 || !d || !(d.width > 0) || !(d.height > 0)) return null;
    return { width: Number(d.width), height: Number(d.height), rotate: Number(d.rotate) || 0, name: String(d.name ?? ""), paperType: Number(d.paperType) || 0 };
  } catch (err) {
    console.warn("label lookup failed", err);
    return null;
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
