# Niimbot Desktop

Cross-platform (macOS / Windows / Linux) label editor for the NIIMBOT B1, built on Electron and
[niimbluelib](https://github.com/MultiMote/niimbluelib).

## Run

```bash
npm install
npm run dev     # Vite dev server + Electron, hot reload
npm start       # production build + Electron
```

## How it works

- **What you see is what prints.** The editor shows the actual 1-bit, 203 dpi bitmap. The
  "Így jön ki a nyomtatóból" panel shows the exact bitmap sent to the printer (rotated and cropped).
- **Label size** follows the RFID tag of the inserted roll automatically after connecting.
  Width = across the printhead, length = along the feed. The B1 printhead is 48 mm (384 dots);
  on wider labels the red strips mark the unprintable edges.
- **Tartalom iránya** rotates the design clockwise into the printer bitmap.
- Connect over **Bluetooth LE** (Web Bluetooth) or **USB-C** (Web Serial). Electron gives the device
  lists to `electron/main.cjs`, which shows them in the app's own picker.
- Templates live in localStorage and can be exported or imported as JSON.

Shortcuts: Del – delete, arrows – nudge (Shift ×8), ⌘/Ctrl+D – duplicate, ⌘/Ctrl+Z – undo,
⌘/Ctrl+P – print.

## Platform notes

- **Linux:** BlueZ is needed for Bluetooth. For USB, add yourself to the `dialout` group (`uucp` on Arch).
- **macOS:** on first connect the system asks for Bluetooth permission.
