const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
  onBluetoothDevices: (cb) => ipcRenderer.on("bt-devices", (_e, list) => cb(list)),
  selectBluetooth: (id) => ipcRenderer.send("bt-select", id),
  onSerialPorts: (cb) => ipcRenderer.on("serial-ports", (_e, list) => cb(list)),
  selectSerial: (id) => ipcRenderer.send("serial-select", id),
  lookupLabel: (barcode) => ipcRenderer.invoke("label-lookup", barcode),
  log: (entry) => ipcRenderer.send("log", entry),
  saveDiagnostics: (report) => ipcRenderer.invoke("diag-save", report),
  copyDiagnostics: (report) => ipcRenderer.invoke("diag-copy", report),
  openLogs: () => ipcRenderer.invoke("open-logs"),
});
