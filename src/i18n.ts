// Tiny i18n: two dictionaries, `t(key, vars)`, and data-i18n attributes for static markup.

const en = {
  // header
  "hdr.new": "New",
  "hdr.newTitle": "New label",
  "hdr.templates": "Templates…",
  "hdr.templatesTitle": "Saved templates",
  "hdr.save": "Save",
  "hdr.saveTitle": "Save as template",
  "hdr.delete": "Delete",
  "hdr.deleteTitle": "Delete the selected template",
  "hdr.export": "Export",
  "hdr.exportTitle": "Export to a JSON file",
  "hdr.import": "Import",
  "hdr.importTitle": "Import from a JSON file",
  "hdr.disconnect": "Disconnect",
  "hdr.print": "🖨 Print…",
  "hdr.printTitle": "Print (⌘/Ctrl+P)",
  "hdr.settingsTitle": "Settings",
  "hdr.statusTitle": "Click for diagnostics (⌘/Ctrl+Alt+D)",

  // printer status
  "status.none": "Not connected",
  "status.connecting": "Connecting…",
  "status.searching": "Looking for the printer…",
  "status.connectingTo": "Connecting to {name}…",
  "status.printer": "Printer",
  "status.lidOpen": "lid open",
  "status.noLabel": "no label",

  // label panel
  "label.title": "Label",
  "label.detected": "✓ detected",
  "label.mismatch": "The design size differs from the roll.",
  "label.fit": "Fit",
  "label.manual": "Set manually",
  "label.backToRoll": "← Back to the detected roll",
  "label.size": "Size",
  "label.custom": "Custom size",
  "label.width": "Width (mm)",
  "label.length": "Length (mm)",
  "label.kind": "Label type",
  "label.unknownRoll": "Unknown roll. Set its size and I'll remember it.",
  "label.left": "{n} left",
  "kind.gaps": "With gaps",
  "kind.black": "Black mark",
  "kind.transparent": "Transparent",
  "kind.continuous": "Continuous",

  // items
  "items.title": "Elements",
  "add.text": "＋ Text",
  "add.qr": "＋ QR",
  "add.barcode": "＋ Barcode",
  "add.image": "＋ Image",
  "add.box": "＋ Frame",
  "type.text": "Text",
  "type.qr": "QR",
  "type.barcode": "Barcode",
  "type.image": "Image",
  "type.box": "Frame",
  "item.empty": "(empty)",
  "item.line": "{n} pt line",
  "item.filled": "filled",
  "item.up": "Bring forward",
  "item.down": "Send backward",
  "item.dup": "Duplicate",
  "item.del": "Delete",

  // stage
  "stage.orientation": "Orientation",
  "stage.landscape": "Landscape",
  "stage.landscapeTitle": "Landscape: the longer side is horizontal",
  "stage.portrait": "Portrait",
  "stage.portraitTitle": "Portrait: the longer side is vertical",
  "stage.flipTitle": "Rotate the content by 180°",
  "stage.preview": "👁 Preview",
  "stage.previewTitle": "See the exact bitmap that will be printed",
  "stage.note": "Editor view. Preview shows the exact pixels.",
  "stage.dims": "{w} × {h} mm  ·  {pw} × {ph} dots",

  // properties
  "props.title": "Properties",
  "props.none": "Select an element on the label or in the list.",
  "props.text": "Text",
  "props.font": "Font",
  "props.bold": "Bold",
  "props.italic": "Italic",
  "props.autoFit": "Auto size",
  "props.invert": "Inverted",
  "props.fontSize": "Font size (dots)",
  "props.align": "Alignment",
  "props.left": "Left",
  "props.center": "Center",
  "props.right": "Right",
  "props.content": "Content",
  "props.ecc": "Error correction",
  "props.format": "Format",
  "props.showText": "Text below the code",
  "props.dither": "Shading (dithering)",
  "props.threshold": "Threshold",
  "props.stroke": "Line (dots, 0 = filled)",
  "props.radius": "Corner radius",
  "props.geometry": "Position and size (mm)",
  "props.w": "Width",
  "props.h": "Height",
  "props.centerH": "↔ Center",
  "props.centerV": "↕ Center",

  // fonts
  "font.system": "System default",
  "font.serif": "Serif (generic)",
  "font.mono": "Monospace (generic)",
  "font.search": "Search…",
  "font.loading": "Loading fonts…",
  "font.none": "No match",

  // diagnostics
  "diag.title": "Diagnostics",
  "diag.reread": "Re-read label",
  "diag.copy": "Copy",
  "diag.reread.done": "Label data re-read",
  "diag.copied": "Copied to clipboard",

  // dialogs
  "dlg.cancel": "Cancel",
  "dlg.close": "Close",
  "dlg.ok": "OK",
  "picker.searching": "Searching…",
  "picker.bt": "Searching for a Bluetooth printer…",
  "picker.btHint": "Turn the printer on. Devices found will appear here.",
  "picker.serial": "Choose a USB serial port",
  "picker.noSerial": "No serial port found. Connect the printer with a USB-C cable and turn it on.",
  "picker.connecting": "Connecting: {name}…",
  "picker.choose": "Several devices found. Pick the printer.",
  "picker.notFound": "No printer found yet. Make sure it is turned on and nearby. Still searching…",

  "preview.title": "Preview",
  "preview.sub": "· exactly this goes on the label (1 bit, 203 dpi)",

  "print.title": "Print",
  "print.looks": "How the label looks",
  "print.out": "How it comes out of the printer",
  "print.feed": "out ↑",
  "print.copies": "Copies",
  "print.density": "Darkness",
  "print.go": "Print",
  "print.goN": "Print ({n})",
  "print.busy": "Printing…",
  "print.label": "Label: <b>{w} × {l} mm</b> · {kind}",
  "print.printer": "Printer: <b>{name}</b>",
  "print.noPrinter": "Printer: <b>not connected</b>",
  "print.onRoll": "On the roll: {n}",
  "print.warnConnect": "Connect to the printer (Bluetooth or USB) in the header.",
  "print.warnLid": "The printer lid is open.",
  "print.warnNoLabel": "There is no label in the printer.",
  "print.warnSize": "The design is {w} × {l} mm, but the printer holds {rw} × {rl} mm labels.",
  "print.sending": "Sending…",
  "print.progress": "Printing {page}/{total}",
  "print.done": "Done",
  "print.printed": "Printed",
  "print.error": "Print error: {msg}",
  "print.notConnected": "No printer connected",

  // templates & files
  "tpl.name": "Template name",
  "tpl.saved": "Saved: {name}",
  "tpl.pickFirst": "Select a template first.",
  "tpl.confirmDelete": "Delete the template “{name}”?",
  "tpl.importFailed": "Import failed: {msg}",
  "tpl.notLabel": "not a label file",
  "doc.newName": "New label",
  "doc.defaultText": "Label",
  "doc.newText": "Text",

  // connection & roll
  "conn.ok": "Connected",
  "conn.failed": "Connection failed: {msg}",
  "roll.lookupFailed": "Couldn't look up the roll size. Set it manually and I'll remember it.",
  "roll.detected": "Label detected: {w} × {l} mm{name}",

  // settings
  "settings.title": "Settings",
  "settings.language": "Language",
  "settings.theme": "Theme",
  "settings.system": "System",
  "settings.systemLang": "System ({lang})",
  "settings.light": "Light",
  "settings.dark": "Dark",

  "diagnostics.title": "Diagnostics",
  "diagnostics.note": "If something goes wrong, save a diagnostics file and send it along with your bug report. It contains the logs, the printer and label data, the printer communication trace and the current design (without images).",
  "diagnostics.save": "Save diagnostics file…",
  "diagnostics.copy": "Copy to clipboard",
  "diagnostics.openLogs": "Open log folder",
  "diagnostics.saved": "Diagnostics file saved",
  "diagnostics.failed": "Diagnostics failed: {msg}",
  "diagnostics.desktopOnly": "Only available in the desktop app",
};

export type Key = keyof typeof en;

const hu: Record<Key, string> = {
  "hdr.new": "Új",
  "hdr.newTitle": "Új címke",
  "hdr.templates": "Sablonok…",
  "hdr.templatesTitle": "Mentett sablonok",
  "hdr.save": "Mentés",
  "hdr.saveTitle": "Mentés sablonként",
  "hdr.delete": "Törlés",
  "hdr.deleteTitle": "Kiválasztott sablon törlése",
  "hdr.export": "Export",
  "hdr.exportTitle": "Exportálás JSON fájlba",
  "hdr.import": "Import",
  "hdr.importTitle": "Importálás JSON fájlból",
  "hdr.disconnect": "Bontás",
  "hdr.print": "🖨 Nyomtatás…",
  "hdr.printTitle": "Nyomtatás (⌘/Ctrl+P)",
  "hdr.settingsTitle": "Beállítások",
  "hdr.statusTitle": "Kattints a diagnosztikai adatokért (⌘/Ctrl+Alt+D)",

  "status.none": "Nincs kapcsolat",
  "status.connecting": "Kapcsolódás…",
  "status.searching": "Nyomtató keresése…",
  "status.connectingTo": "Csatlakozás: {name}…",
  "status.printer": "Nyomtató",
  "status.lidOpen": "fedél nyitva",
  "status.noLabel": "nincs címke",

  "label.title": "Címke",
  "label.detected": "✓ felismerve",
  "label.mismatch": "A terv mérete eltér a tekercstől.",
  "label.fit": "Igazítás",
  "label.manual": "Kézi beállítás",
  "label.backToRoll": "← Vissza a felismert tekercshez",
  "label.size": "Méret",
  "label.custom": "Egyedi méret",
  "label.width": "Szélesség (mm)",
  "label.length": "Hossz (mm)",
  "label.kind": "Címke típus",
  "label.unknownRoll": "Ismeretlen tekercs. Állítsd be a méretét, és megjegyzem.",
  "label.left": "{n} db maradt",
  "kind.gaps": "Réses",
  "kind.black": "Fekete jelöléses",
  "kind.transparent": "Átlátszó",
  "kind.continuous": "Folyamatos",

  "items.title": "Elemek",
  "add.text": "＋ Szöveg",
  "add.qr": "＋ QR",
  "add.barcode": "＋ Vonalkód",
  "add.image": "＋ Kép",
  "add.box": "＋ Keret",
  "type.text": "Szöveg",
  "type.qr": "QR",
  "type.barcode": "Vonalkód",
  "type.image": "Kép",
  "type.box": "Keret",
  "item.empty": "(üres)",
  "item.line": "{n} pt vonal",
  "item.filled": "kitöltött",
  "item.up": "Előrébb",
  "item.down": "Hátrébb",
  "item.dup": "Duplikálás",
  "item.del": "Törlés",

  "stage.orientation": "Tájolás",
  "stage.landscape": "Fekvő",
  "stage.landscapeTitle": "Fekvő: a hosszabb oldal vízszintes",
  "stage.portrait": "Álló",
  "stage.portraitTitle": "Álló: a hosszabb oldal függőleges",
  "stage.flipTitle": "Tartalom elforgatása 180°-kal",
  "stage.preview": "👁 Előnézet",
  "stage.previewTitle": "A pontos, nyomtatandó pixelkép megtekintése",
  "stage.note": "Szerkesztő nézet. A pontos, pixeles képet az Előnézet mutatja.",
  "stage.dims": "{w} × {h} mm  ·  {pw} × {ph} pont",

  "props.title": "Tulajdonságok",
  "props.none": "Válassz ki egy elemet a címkén vagy a listában.",
  "props.text": "Szöveg",
  "props.font": "Betűtípus",
  "props.bold": "Félkövér",
  "props.italic": "Dőlt",
  "props.autoFit": "Automatikus méret",
  "props.invert": "Inverz",
  "props.fontSize": "Betűméret (pont)",
  "props.align": "Igazítás",
  "props.left": "Balra",
  "props.center": "Középre",
  "props.right": "Jobbra",
  "props.content": "Tartalom",
  "props.ecc": "Hibajavítás",
  "props.format": "Formátum",
  "props.showText": "Szöveg a kód alatt",
  "props.dither": "Árnyalás (dithering)",
  "props.threshold": "Küszöb",
  "props.stroke": "Vonal (pont, 0 = kitöltött)",
  "props.radius": "Lekerekítés",
  "props.geometry": "Pozíció és méret (mm)",
  "props.w": "Szélesség",
  "props.h": "Magasság",
  "props.centerH": "↔ Középre",
  "props.centerV": "↕ Középre",

  "font.system": "Rendszer alapértelmezett",
  "font.serif": "Talpas (általános)",
  "font.mono": "Fix szélességű (általános)",
  "font.search": "Keresés…",
  "font.loading": "Betűtípusok betöltése…",
  "font.none": "Nincs találat",

  "diag.title": "Diagnosztika",
  "diag.reread": "Címke újraolvasása",
  "diag.copy": "Másolás",
  "diag.reread.done": "Címkeadatok újraolvasva",
  "diag.copied": "Vágólapra másolva",

  "dlg.cancel": "Mégse",
  "dlg.close": "Bezárás",
  "dlg.ok": "OK",
  "picker.searching": "Eszköz keresése…",
  "picker.bt": "Bluetooth nyomtató keresése…",
  "picker.btHint": "Kapcsold be a nyomtatót. A talált eszközök itt jelennek meg.",
  "picker.serial": "USB soros port kiválasztása",
  "picker.noSerial": "Nem található soros port. Csatlakoztasd USB-C kábellel és kapcsold be a nyomtatót.",
  "picker.connecting": "Csatlakozás: {name}…",
  "picker.choose": "Több eszközt találtam. Válaszd ki a nyomtatót.",
  "picker.notFound": "Még nem találtam nyomtatót. Ellenőrizd, hogy be van-e kapcsolva és a közelben van-e. Tovább keresek…",

  "preview.title": "Előnézet",
  "preview.sub": "· pontosan ez kerül a címkére (1 bit, 203 dpi)",

  "print.title": "Nyomtatás",
  "print.looks": "Így néz ki a címke",
  "print.out": "Így jön ki a nyomtatóból",
  "print.feed": "kifelé ↑",
  "print.copies": "Példány",
  "print.density": "Sötétség",
  "print.go": "Nyomtatás",
  "print.goN": "Nyomtatás ({n} db)",
  "print.busy": "Nyomtatás…",
  "print.label": "Címke: <b>{w} × {l} mm</b> · {kind}",
  "print.printer": "Nyomtató: <b>{name}</b>",
  "print.noPrinter": "Nyomtató: <b>nincs csatlakoztatva</b>",
  "print.onRoll": "Tekercsen: {n} db",
  "print.warnConnect": "Csatlakozz a nyomtatóhoz (Bluetooth vagy USB) a fejlécben.",
  "print.warnLid": "A nyomtató fedele nyitva van.",
  "print.warnNoLabel": "Nincs címke a nyomtatóban.",
  "print.warnSize": "A terv {w} × {l} mm-es, de a nyomtatóban {rw} × {rl} mm-es címke van.",
  "print.sending": "Küldés…",
  "print.progress": "Nyomtatás {page}/{total}",
  "print.done": "Kész",
  "print.printed": "Kinyomtatva",
  "print.error": "Nyomtatási hiba: {msg}",
  "print.notConnected": "Nincs nyomtató csatlakoztatva",

  "tpl.name": "Sablon neve",
  "tpl.saved": "Mentve: {name}",
  "tpl.pickFirst": "Előbb válassz ki egy sablont.",
  "tpl.confirmDelete": "Törlöd a(z) „{name}” sablont?",
  "tpl.importFailed": "Import sikertelen: {msg}",
  "tpl.notLabel": "nem címkefájl",
  "doc.newName": "Új címke",
  "doc.defaultText": "Címke",
  "doc.newText": "Szöveg",

  "conn.ok": "Csatlakozva",
  "conn.failed": "Kapcsolódás sikertelen: {msg}",
  "roll.lookupFailed": "A tekercs méretét nem sikerült lekérdezni. Állítsd be kézzel, és megjegyzem.",
  "roll.detected": "Címke felismerve: {w} × {l} mm{name}",

  "settings.title": "Beállítások",
  "settings.language": "Nyelv",
  "settings.theme": "Téma",
  "settings.system": "Rendszer",
  "settings.systemLang": "Rendszer ({lang})",
  "settings.light": "Világos",
  "settings.dark": "Sötét",

  "diagnostics.title": "Diagnosztika",
  "diagnostics.note": "Ha valami nem működik, ments egy diagnosztikai fájlt, és küldd el a hibajelentéssel. Benne vannak a naplók, a nyomtató és a címke adatai, a nyomtatóval folytatott kommunikáció és az aktuális terv (képek nélkül).",
  "diagnostics.save": "Diagnosztikai fájl mentése…",
  "diagnostics.copy": "Másolás vágólapra",
  "diagnostics.openLogs": "Naplómappa megnyitása",
  "diagnostics.saved": "Diagnosztikai fájl elmentve",
  "diagnostics.failed": "Diagnosztika sikertelen: {msg}",
  "diagnostics.desktopOnly": "Csak az asztali alkalmazásban érhető el",
};

export type Lang = "en" | "hu";
export type LangPref = "system" | Lang;
export const LANG_NAMES: Record<Lang, string> = { en: "English", hu: "Magyar" };

const dicts: Record<Lang, Record<Key, string>> = { en, hu };
let current: Lang = "en";

/** First supported language in the OS/browser preference list, else English. */
export function systemLang(): Lang {
  for (const l of navigator.languages ?? [navigator.language]) {
    const base = l.toLowerCase().split("-")[0];
    if (base in dicts) return base as Lang;
  }
  return "en";
}

export function setLang(pref: LangPref) {
  current = pref === "system" ? systemLang() : pref;
  document.documentElement.lang = current;
}

export function getLang(): Lang {
  return current;
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dicts[current][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Fill static markup: data-i18n (text), data-i18n-title, data-i18n-ph (placeholder). */
export function applyStatic(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n as Key);
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle as Key);
  for (const el of root.querySelectorAll<HTMLInputElement>("[data-i18n-ph]")) el.placeholder = t(el.dataset.i18nPh as Key);
}
