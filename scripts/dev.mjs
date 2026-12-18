// Start the Vite dev server, then Electron pointed at it.
import { createServer } from "vite";
import { spawn } from "node:child_process";
import path from "node:path";
import electronPath from "electron";

const server = await createServer({ configFile: "vite.config.mts" });
await server.listen();
const url = server.resolvedUrls.local[0];
console.log(`vite: ${url}`);

let child;
if (process.platform === "darwin") {
  // macOS checks Bluetooth permission against the "responsible" app, which is whatever
  // launched us (a terminal, an IDE...). If that app's Info.plist has no Bluetooth usage
  // description, TCC kills Electron the moment it scans. Launching through LaunchServices
  // makes Electron.app responsible for itself, and it does have the description.
  const appBundle = path.resolve(path.dirname(electronPath), "..", "..");
  child = spawn(
    "open",
    ["-W", "-n", "-a", appBundle, "--env", `VITE_DEV_SERVER_URL=${url}`, "--args", process.cwd()],
    { stdio: "inherit" },
  );
} else {
  child = spawn(electronPath, ["."], { stdio: "inherit", env: { ...process.env, VITE_DEV_SERVER_URL: url } });
}

child.on("close", async (code, signal) => {
  if (signal || code) console.log(`electron exited: ${signal ?? `code ${code}`}`);
  await server.close();
  process.exit(code ?? 0);
});
