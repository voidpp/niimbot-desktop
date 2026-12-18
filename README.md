# Niimbot Desktop

Unofficial cross-platform (macOS / Windows / Linux) label editor for the NIIMBOT B1, built on
Electron and [niimbluelib](https://github.com/MultiMote/niimbluelib). Not affiliated with NIIMBOT.

## Install

Download the package for your system from the
[Releases](https://github.com/voidpp/niimbot-desktop/releases) page:

| System | File |
| --- | --- |
| macOS, Apple Silicon (M1 and later) | `niimbot-desktop-<version>-mac-arm64.dmg` |
| macOS, Intel | `niimbot-desktop-<version>-mac-x64.dmg` |
| Windows | `…-win-x64-setup.exe` (installer) or `…-win-x64-portable.exe` (no install) |
| Linux | `…-linux-x86_64.AppImage`, or `…-linux-amd64.deb` for Debian/Ubuntu |

The packages are not signed with a paid developer certificate, so the system warns the first time:

- **macOS:** "can't be opened" or "damaged": open it once with right-click → **Open**, or allow it
  under System Settings → Privacy & Security → **Open Anyway**. If macOS still refuses, run
  `xattr -cr "/Applications/Niimbot Desktop.app"`. On first connect it asks for Bluetooth access.
- **Windows:** SmartScreen says "Windows protected your PC": click **More info** → **Run anyway**.
- **Linux:** make the AppImage executable (`chmod +x`) and run it. Bluetooth needs BlueZ; for USB,
  add yourself to the `dialout` group (`uucp` on Arch).

## Reporting a problem

Settings (⚙) → **Diagnostics** → **Save diagnostics file…**, and attach the file to your issue. It
holds the logs, printer and label data, the printer communication trace and the current design
(without images). Paths to your home folder are replaced with `~`.

## Development

```bash
npm install
npm run dev        # Vite dev server + Electron, hot reload
npm start          # production build + Electron
npm run dist:mac   # installers into release/ (also dist:win, dist:linux, or dist for all)
```

`npm run icon` renders `build/icon.svg` to `build/icon.png`. Pushing a `v*` tag builds the
installers on GitHub Actions for all three systems and publishes them as a release.

## How it works

- **Label size** comes from the roll: the B1 reports the RFID barcode of the inserted roll, and the
  size is looked up in NIIMBOT's cloud (as the official app does), then cached. Width = across the
  printhead, length = along the feed. The B1 printhead is 48 mm (384 dots); on wider labels the red
  strips mark the unprintable edges.
- The editor shows an idealised view; **Preview** shows the exact 1-bit, 203 dpi bitmap that is sent
  to the printer.
- Connect over **Bluetooth LE** (Web Bluetooth) or **USB-C** (Web Serial). Electron gives the device
  lists to `electron/main.cjs`; the app picks the printer on its own when it can.
- Templates live in localStorage and can be exported or imported as JSON.

Shortcuts: Del – delete, arrows – nudge (Shift ×8), ⌘/Ctrl+D – duplicate, ⌘/Ctrl+Z – undo,
⌘/Ctrl+P – print.
