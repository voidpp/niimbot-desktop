import "./style.css";
import {
  DOTS_PER_MM,
  FRAME_DEFAULT_SIZE,
  FRAME_STYLES,
  LABEL_PRESETS,
  PATTERN_STYLES,
  frameStyle,
  designSize,
  newBarcode,
  newBox,
  newDoc,
  newImage,
  newQr,
  newText,
  setLabelSize,
  setRotation,
  uid,
  type Item,
  type LabelDoc,
  type LabelKind,
  type Rotation,
} from "./model";
import { cssFamily, drawFrame, drawItems, fontString, printheadMargin, renderDesign, setRenderInvalidator, toPrintBitmap } from "./render";
import { Printer, type PrinterState } from "./printer";
import { installGlobalHandlers, log, logSnapshot, sanitize, setLogForwarder, type LogEntry } from "./log";
import { applyStatic, getLang, LANG_NAMES, setLang, systemLang, t, type Lang, type LangPref } from "./i18n";

// ---------------------------------------------------------------- desktop bridge
interface PickItem { id: string; name: string; detail?: string }
interface DesktopBridge {
  platform: string;
  onBluetoothDevices(cb: (l: PickItem[]) => void): void;
  selectBluetooth(id: string): void;
  onSerialPorts(cb: (l: PickItem[]) => void): void;
  selectSerial(id: string): void;
  lookupLabel(barcode: string): Promise<{ width: number; height: number; rotate: number; name: string; paperType: number } | null>;
  log(entry: LogEntry): void;
  saveDiagnostics(report: unknown): Promise<string | null>;
  copyDiagnostics(report: unknown): Promise<number>;
  openLogs(): Promise<string>;
}
const desktop = (window as unknown as { desktop?: DesktopBridge }).desktop;

// Logging first, so even startup problems end up in the diagnostics.
if (desktop) setLogForwarder((e) => desktop.log(e));
installGlobalHandlers();
const L = log("app");
const LC = log("connect");
const LR = log("roll");

// ---------------------------------------------------------------- helpers
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mm = (dots: number) => Math.round((dots / DOTS_PER_MM) * 10) / 10;
const dots = (mmv: number) => Math.round(mmv * DOTS_PER_MM);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

let toastTimer = 0;
function toast(msg: string, err = false) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (err ? " err" : "");
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), err ? 6000 : 3000);
}

// ---------------------------------------------------------------- settings (language, theme)
// Runs before anything else renders, so the first paint is already in the right language/theme.
type ThemePref = "system" | "light" | "dark";
interface Settings {
  lang: LangPref;
  theme: ThemePref;
}
const LS_SETTINGS = "niimbot.settings";
function loadSettings(): Settings {
  const def: Settings = { lang: "system", theme: "system" };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(LS_SETTINGS) || "{}") };
  } catch {
    return def;
  }
}
let settings = loadSettings();
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const dark = settings.theme === "system" ? darkQuery.matches : settings.theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
darkQuery.addEventListener("change", applyTheme);
setLang(settings.lang);
applyTheme();
applyStatic();
L.info("renderer start", { settings, lang: getLang(), theme: document.documentElement.dataset.theme, userAgent: navigator.userAgent });

// ---------------------------------------------------------------- state
const LS_CURRENT = "niimbot.current";
const LS_TEMPLATES = "niimbot.templates";

let doc: LabelDoc = loadCurrent() ?? newDoc();
let selectedId: string | null = null;
let design: HTMLCanvasElement = document.createElement("canvas");
const printer = new Printer();
let pstate: PrinterState = printer.state;
let printing = false;

const undoStack: string[] = [];
const redoStack: string[] = [];
let lastSnapshot = JSON.stringify(doc);

function loadCurrent(): LabelDoc | null {
  try {
    const s = localStorage.getItem(LS_CURRENT);
    return s ? (JSON.parse(s) as LabelDoc) : null;
  } catch {
    return null;
  }
}

function templates(): Record<string, LabelDoc> {
  try {
    return JSON.parse(localStorage.getItem(LS_TEMPLATES) || "{}");
  } catch {
    return {};
  }
}

/** Record an undo step and persist. Call after every finished change. */
function commit() {
  const snap = JSON.stringify(doc);
  if (snap === lastSnapshot) return;
  undoStack.push(lastSnapshot);
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  lastSnapshot = snap;
  localStorage.setItem(LS_CURRENT, snap);
}

function restore(snap: string) {
  doc = JSON.parse(snap);
  lastSnapshot = snap;
  localStorage.setItem(LS_CURRENT, snap);
  if (!doc.items.some((i) => i.id === selectedId)) selectedId = null;
  refreshAll();
}

const selected = (): Item | undefined => doc.items.find((i) => i.id === selectedId);

// ---------------------------------------------------------------- rendering
const editor = $<HTMLCanvasElement>("editor");
const wrap = $("canvas-wrap");
let viewScale = 2;


function redraw() {
  renderDesign(doc, design);
  drawEditor();
  drawPrintPreview();
  const { w, h } = designSize(doc);
  $("dims").textContent = t("stage.dims", { w: mm(w), h: mm(h), pw: w, ph: h });
}
setRenderInvalidator(redraw);

function drawEditor() {
  const { w, h } = designSize(doc);
  const availW = wrap.clientWidth - 60;
  const availH = wrap.clientHeight - 60;
  viewScale = Math.max(0.5, Math.min(availW / w, availH / h, 5));
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.round(w * viewScale);
  const cssH = Math.round(h * viewScale);
  editor.style.width = cssW + "px";
  editor.style.height = cssH + "px";
  editor.width = Math.round(cssW * dpr);
  editor.height = Math.round(cssH * dpr);
  const ctx = editor.getContext("2d")!;
  ctx.setTransform(dpr * viewScale, 0, 0, dpr * viewScale, 0, 0);
  // Idealised view at screen resolution; the exact bitmap is in Előnézet and the print dialog.
  drawItems(ctx, doc, false);

  // Areas the printhead cannot reach (labels wider than 48 mm).
  const margin = printheadMargin(doc, pstate.printheadDots);
  if (margin > 0) {
    ctx.fillStyle = "rgba(255, 80, 80, 0.18)";
    if (doc.rotation % 180 === 0) {
      ctx.fillRect(0, 0, margin, h);
      ctx.fillRect(w - margin, 0, margin, h);
    } else {
      ctx.fillRect(0, 0, w, margin);
      ctx.fillRect(0, h - margin, w, margin);
    }
  }

  const px = 1 / viewScale; // one screen pixel in design units
  for (const it of doc.items) {
    const sel = it.id === selectedId;
    ctx.lineWidth = (sel ? 1.5 : 1) * px;
    ctx.strokeStyle = sel ? "#4f8cff" : "rgba(79, 140, 255, 0.25)";
    ctx.setLineDash(sel ? [] : [4 * px, 3 * px]);
    ctx.strokeRect(it.x, it.y, it.w, it.h);
    if (sel) {
      const hs = HANDLE * px;
      ctx.fillStyle = "#4f8cff";
      ctx.fillRect(it.x + it.w - hs / 2, it.y + it.h - hs / 2, hs, hs);
    }
  }
  ctx.setLineDash([]);
}

function printBitmap() {
  return toPrintBitmap(doc, design, pstate.printheadDots);
}

function showBitmap(id: string, bmp: HTMLCanvasElement, maxW: number, maxH: number) {
  const c = $<HTMLCanvasElement>(id);
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  const s = Math.min(maxW / bmp.width, maxH / bmp.height, 3);
  c.style.width = Math.round(bmp.width * s) + "px";
  c.style.height = Math.round(bmp.height * s) + "px";
}

/** Previews live in the print dialog; only draw them while it is open. */
function drawPrintPreview() {
  if (!$<HTMLDialogElement>("print-dlg").open) return;
  showBitmap("pd-design", design, 440, 300);
  showBitmap("print-preview", printBitmap(), 200, 120);
}

// ---------------------------------------------------------------- editor interaction
const HANDLE = 10; // screen px
let drag: null | { mode: "move" | "resize"; id: string; sx: number; sy: number; orig: Item } = null;

function toDesign(e: PointerEvent) {
  const r = editor.getBoundingClientRect();
  return { x: (e.clientX - r.left) / viewScale, y: (e.clientY - r.top) / viewScale };
}

function hit(x: number, y: number): Item | undefined {
  for (let i = doc.items.length - 1; i >= 0; i--) {
    const it = doc.items[i];
    if (x >= it.x && x <= it.x + it.w && y >= it.y && y <= it.y + it.h) return it;
  }
  return undefined;
}

function onHandle(it: Item, x: number, y: number) {
  const tol = HANDLE / viewScale;
  return Math.abs(x - (it.x + it.w)) <= tol && Math.abs(y - (it.y + it.h)) <= tol;
}

editor.addEventListener("pointerdown", (e) => {
  const p = toDesign(e);
  const cur = selected();
  if (cur && onHandle(cur, p.x, p.y)) {
    drag = { mode: "resize", id: cur.id, sx: p.x, sy: p.y, orig: clone(cur) };
  } else {
    const it = hit(p.x, p.y);
    selectedId = it?.id ?? null;
    if (it) drag = { mode: "move", id: it.id, sx: p.x, sy: p.y, orig: clone(it) };
    refreshSelection();
  }
  if (drag) editor.setPointerCapture(e.pointerId);
});

editor.addEventListener("pointermove", (e) => {
  const p = toDesign(e);
  if (!drag) {
    const cur = selected();
    editor.style.cursor = cur && onHandle(cur, p.x, p.y) ? "nwse-resize" : hit(p.x, p.y) ? "move" : "default";
    return;
  }
  const it = doc.items.find((i) => i.id === drag!.id);
  if (!it) return;
  const dx = Math.round(p.x - drag.sx);
  const dy = Math.round(p.y - drag.sy);
  const { w, h } = designSize(doc);
  if (drag.mode === "move") {
    it.x = snap(drag.orig.x + dx, it.w, w);
    it.y = snap(drag.orig.y + dy, it.h, h);
  } else {
    it.w = Math.max(8, drag.orig.w + dx);
    it.h = Math.max(8, drag.orig.h + dy);
    const keepAspect = it.type === "qr" || (e.shiftKey && it.type === "image");
    if (keepAspect) {
      const ratio = drag.orig.w / drag.orig.h;
      if (it.w / it.h > ratio) it.w = Math.round(it.h * ratio);
      else it.h = Math.round(it.w / ratio);
    }
  }
  redraw();
});

/** Snap position to label edges and center (within 4 dots). */
function snap(pos: number, size: number, total: number) {
  const candidates = [0, total - size, Math.round((total - size) / 2)];
  for (const c of candidates) if (Math.abs(pos - c) <= 4) return c;
  return pos;
}

editor.addEventListener("pointerup", () => {
  if (!drag) return;
  drag = null;
  commit();
  renderProps();
});

window.addEventListener("resize", () => drawEditor());

window.addEventListener("keydown", (e) => {
  const inField = (e.target as HTMLElement).matches("input, textarea, select");
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === "z" && !inField) {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === "p") {
    e.preventDefault();
    void doPrint();
    return;
  }
  if (inField) return;
  const it = selected();
  if (!it) return;
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    removeItem(it.id);
  } else if (mod && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicate(it.id);
  } else if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    const step = e.shiftKey ? 8 : 1;
    if (e.key === "ArrowLeft") it.x -= step;
    if (e.key === "ArrowRight") it.x += step;
    if (e.key === "ArrowUp") it.y -= step;
    if (e.key === "ArrowDown") it.y += step;
    redraw();
    commit();
    renderProps();
  }
});

function undo() {
  const s = undoStack.pop();
  if (!s) return;
  redoStack.push(lastSnapshot);
  restore(s);
}
function redo() {
  const s = redoStack.pop();
  if (!s) return;
  undoStack.push(lastSnapshot);
  restore(s);
}

// ---------------------------------------------------------------- items
function addItem(it: Item) {
  doc.items.push(it);
  selectedId = it.id;
  commit();
  refreshAll();
}

function removeItem(id: string) {
  doc.items = doc.items.filter((i) => i.id !== id);
  if (selectedId === id) selectedId = null;
  commit();
  refreshAll();
}

function duplicate(id: string) {
  const it = doc.items.find((i) => i.id === id);
  if (!it) return;
  addItem({ ...clone(it), id: uid(), x: it.x + 8, y: it.y + 8 });
}

/** Move an item to a new stacking position (index in doc.items: 0 is at the bottom). */
function moveItemTo(id: string, to: number) {
  const from = doc.items.findIndex((x) => x.id === id);
  if (from < 0 || from === to) return;
  const [it] = doc.items.splice(from, 1);
  doc.items.splice(Math.max(0, Math.min(to, doc.items.length)), 0, it);
  commit();
  refreshAll();
}

function itemName(it: Item) {
  if (it.type === "text") return it.text.split("\n")[0] || t("item.empty");
  if (it.type === "qr" || it.type === "barcode") return it.data || t("item.empty");
  if (it.type === "image") return `${mm(it.w)}×${mm(it.h)} mm`;
  const st = frameStyle(it);
  return st === "filled" ? t("frame.filled") : `${t(`frame.${st}`)} · ${t("item.line", { n: it.stroke })}`;
}

function renderItemList() {
  const ul = $("item-list");
  ul.innerHTML = "";
  // Topmost first, like layer lists usually show.
  for (const it of [...doc.items].reverse()) {
    const li = document.createElement("li");
    li.className = it.id === selectedId ? "sel" : "";
    li.dataset.id = it.id;
    li.title = t("item.dragHint");
    li.innerHTML = `<span class="grip" aria-hidden="true">⠿</span><span class="kind"></span><span class="name"></span><span class="ops">
      <button data-op="dup">⧉</button><button data-op="del" class="danger">✕</button></span>`;
    for (const [op, key] of [["dup", "item.dup"], ["del", "item.del"]] as const)
      (li.querySelector(`[data-op="${op}"]`) as HTMLElement).title = t(key);
    li.querySelector(".kind")!.textContent = t(`type.${it.type}`);
    li.querySelector(".name")!.textContent = itemName(it);
    li.addEventListener("click", (e) => {
      if (listDragged) return; // the click that ends a drag
      const op = (e.target as HTMLElement).dataset.op;
      if (op === "dup") return duplicate(it.id);
      if (op === "del") return removeItem(it.id);
      selectedId = it.id;
      refreshSelection();
    });
    li.addEventListener("pointerdown", (e) => startListDrag(e, li, it.id));
    ul.appendChild(li);
  }
}

// Drag to reorder: the row follows the pointer, a line shows where it will land.
let listDragged = false;
function startListDrag(e: PointerEvent, li: HTMLLIElement, id: string) {
  if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
  const ul = $("item-list");
  const startY = e.clientY;
  let dragging = false;
  let slot = -1; // display position the row would land at (0 = top of the list)
  listDragged = false;

  const rows = () => [...ul.querySelectorAll<HTMLLIElement>("li")];
  const clearMarks = () => rows().forEach((r) => r.classList.remove("drop-above", "drop-below"));

  const move = (ev: PointerEvent) => {
    if (!dragging) {
      if (Math.abs(ev.clientY - startY) < 4) return;
      dragging = true;
      li.setPointerCapture(ev.pointerId);
      li.classList.add("dragging");
      document.body.classList.add("list-dragging");
    }
    li.style.transform = `translateY(${ev.clientY - startY}px)`;
    const others = rows().filter((r) => r !== li);
    slot = others.findIndex((r) => {
      const b = r.getBoundingClientRect();
      return ev.clientY < b.top + b.height / 2;
    });
    if (slot < 0) slot = others.length;
    clearMarks();
    if (others.length === 0) return;
    if (slot < others.length) others[slot].classList.add("drop-above");
    else others[others.length - 1].classList.add("drop-below");
  };

  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    document.body.classList.remove("list-dragging");
    if (!dragging) return;
    listDragged = true;
    setTimeout(() => (listDragged = false));
    li.classList.remove("dragging");
    li.style.transform = "";
    clearMarks();
    // Display order is top-first; doc.items is bottom-first.
    const n = doc.items.length;
    selectedId = id;
    moveItemTo(id, n - 1 - slot);
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

// ---------------------------------------------------------------- properties panel
type FieldOpts = { min?: number; max?: number; step?: number };

/** Small preview of a frame style for the style grid (cached: they never change). */
const thumbCache = new Map<string, string>();
function frameThumb(style: (typeof FRAME_STYLES)[number]): HTMLImageElement {
  let url = thumbCache.get(style);
  if (!url) {
    const c = document.createElement("canvas");
    c.width = 112;
    c.height = 72;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    // Drawn at a quarter of a 50 × 30 mm label, so patterns look as they will in print.
    ctx.scale(0.25, 0.25);
    drawFrame(ctx, style, 32, 32, 384, 224, 6, FRAME_DEFAULT_SIZE[style]);
    url = c.toDataURL();
    thumbCache.set(style, url);
  }
  const img = new Image(56, 36);
  img.src = url;
  img.alt = "";
  return img;
}

function renderProps() {
  const body = $("props-body");
  const it = selected();
  body.innerHTML = "";
  body.className = it ? "" : "muted";
  if (!it) {
    body.textContent = t("props.none");
    return;
  }

  const change = (fn: () => void) => () => {
    fn();
    redraw();
    renderItemList();
  };

  const field = (label: string, input: HTMLElement) => {
    const l = document.createElement("label");
    l.textContent = label;
    l.appendChild(input);
    return l;
  };
  const block = (label: string, el: HTMLElement) => {
    const d = document.createElement("div");
    d.className = "field-block";
    const t = document.createElement("div");
    t.className = "field-label";
    t.textContent = label;
    d.append(t, el);
    return d;
  };
  const num = (label: string, value: number, set: (v: number) => void, o: FieldOpts = {}) => {
    const i = document.createElement("input");
    i.type = "number";
    i.value = String(value);
    if (o.min !== undefined) i.min = String(o.min);
    if (o.max !== undefined) i.max = String(o.max);
    i.step = String(o.step ?? 1);
    i.addEventListener("input", change(() => i.value !== "" && set(Number(i.value))));
    i.addEventListener("change", commit);
    return field(label, i);
  };
  const text = (label: string, value: string, set: (v: string) => void, multiline = false) => {
    const i = document.createElement(multiline ? "textarea" : "input") as HTMLInputElement;
    i.value = value;
    i.addEventListener("input", change(() => set(i.value)));
    i.addEventListener("change", commit);
    return field(label, i);
  };
  const select = <T extends string>(label: string, value: T, options: [T, string][], set: (v: T) => void) => {
    const s = document.createElement("select");
    for (const [v, t] of options) s.add(new Option(t, v, false, v === value));
    s.addEventListener("change", () => {
      change(() => set(s.value as T))();
      commit();
      renderProps();
    });
    return field(label, s);
  };
  const check = (label: string, value: boolean, set: (v: boolean) => void) => {
    const l = document.createElement("label");
    l.className = "check";
    const i = document.createElement("input");
    i.type = "checkbox";
    i.checked = value;
    i.addEventListener("change", () => {
      change(() => set(i.checked))();
      commit();
      renderProps();
    });
    l.append(i, label);
    return l;
  };
  const row = (...els: HTMLElement[]) => {
    const d = document.createElement("div");
    d.className = els.length === 3 ? "row3" : "row2";
    d.append(...els);
    return d;
  };

  if (it.type === "text") {
    body.append(
      text(t("props.text"), it.text, (v) => (it.text = v), true),
      // Not a <label>: a label would forward clicks in the list back to the picker button.
      block(t("props.font"), fontPicker(it.fontFamily, (v) => {
        it.fontFamily = v;
        redraw();
        renderItemList();
        commit();
        // Make sure the face is loaded before the next paint.
        document.fonts.load(fontString(it, 40)).then(redraw, () => {});
      })),
      row(check(t("props.bold"), it.bold, (v) => (it.bold = v)), check(t("props.italic"), it.italic, (v) => (it.italic = v))),
      row(check(t("props.autoFit"), it.autoFit, (v) => (it.autoFit = v)), check(t("props.invert"), it.invert, (v) => (it.invert = v))),
    );
    if (!it.autoFit) body.append(num(t("props.fontSize"), it.fontSize, (v) => (it.fontSize = v), { min: 6, max: 400 }));
    body.append(select(t("props.align"), it.align, [["left", t("props.left")], ["center", t("props.center")], ["right", t("props.right")]], (v) => (it.align = v)));
  } else if (it.type === "qr") {
    body.append(
      text(t("props.content"), it.data, (v) => (it.data = v), true),
      select(t("props.ecc"), it.ecc, [["L", "L (7%)"], ["M", "M (15%)"], ["Q", "Q (25%)"], ["H", "H (30%)"]], (v) => (it.ecc = v)),
    );
  } else if (it.type === "barcode") {
    body.append(
      text(t("props.content"), it.data, (v) => (it.data = v)),
      select(t("props.format"), it.format, [["CODE128", "Code 128"], ["CODE39", "Code 39"], ["EAN13", "EAN-13"]], (v) => (it.format = v)),
      check(t("props.showText"), it.showText, (v) => (it.showText = v)),
    );
  } else if (it.type === "image") {
    body.append(check(t("props.dither"), it.dither, (v) => (it.dither = v)));
    if (!it.dither) {
      const r = document.createElement("input");
      r.type = "range";
      r.min = "10";
      r.max = "245";
      r.value = String(it.threshold);
      r.addEventListener("input", change(() => (it.threshold = Number(r.value))));
      r.addEventListener("change", commit);
      body.append(field(t("props.threshold"), r));
    }
  } else if (it.type === "box") {
    const style = frameStyle(it);
    const grid = document.createElement("div");
    grid.className = "frame-grid";
    for (const st of FRAME_STYLES) {
      const b = document.createElement("button");
      b.type = "button";
      b.title = t(`frame.${st}`);
      b.classList.toggle("on", st === style);
      b.append(frameThumb(st));
      b.addEventListener("click", () => {
        it.style = st;
        it.radius = FRAME_DEFAULT_SIZE[st];
        if (st !== "filled" && it.stroke <= 0) it.stroke = 3;
        redraw();
        commit();
        renderProps();
      });
      grid.append(b);
    }
    body.append(block(`${t("props.frameStyle")}: ${t(`frame.${style}`)}`, grid));
    const sizeLabel = PATTERN_STYLES.includes(style) ? t("props.pattern") : t("props.radius");
    body.append(
      style === "filled"
        ? num(t("props.radius"), it.radius, (v) => (it.radius = v), { min: 0, max: 200 })
        : row(
            num(t("props.line"), it.stroke, (v) => (it.stroke = Math.max(1, v)), { min: 1, max: 40 }),
            num(sizeLabel, it.radius, (v) => (it.radius = v), { min: 0, max: 200 }),
          ),
    );
  }

  const geo = document.createElement("div");
  geo.innerHTML = `<h3 style="margin-top:14px"></h3>`;
  geo.querySelector("h3")!.textContent = t("props.geometry");
  geo.append(
    row(
      num("X", mm(it.x), (v) => (it.x = dots(v)), { step: 0.5 }),
      num("Y", mm(it.y), (v) => (it.y = dots(v)), { step: 0.5 }),
    ),
    row(
      num(t("props.w"), mm(it.w), (v) => (it.w = Math.max(1, dots(v))), { step: 0.5, min: 1 }),
      num(t("props.h"), mm(it.h), (v) => (it.h = Math.max(1, dots(v))), { step: 0.5, min: 1 }),
    ),
  );
  const center = document.createElement("div");
  center.className = "row2";
  const { w, h } = designSize(doc);
  for (const [label, fn] of [
    [t("props.centerH"), () => (it.x = Math.round((w - it.w) / 2))],
    [t("props.centerV"), () => (it.y = Math.round((h - it.h) / 2))],
  ] as const) {
    const b = document.createElement("button");
    b.textContent = label;
    b.style.fontSize = "11px";
    b.addEventListener("click", () => {
      fn();
      redraw();
      commit();
      renderProps();
    });
    center.appendChild(b);
  }
  geo.appendChild(center);
  body.appendChild(geo);
}

// ---------------------------------------------------------------- font picker
const FALLBACK_FONTS = ["Helvetica", "Arial", "Arial Black", "Georgia", "Times New Roman", "Courier New", "Verdana", "Trebuchet MS", "Impact", "Menlo", "Consolas"];
const GENERIC_CHOICES = (): [string, string][] => [
  ["system-ui", t("font.system")],
  ["serif", t("font.serif")],
  ["monospace", t("font.mono")],
];
let fontFamilies: string[] | null = null;

/** Installed font families via the Local Font Access API (Chromium); falls back to a short list. */
async function installedFonts(): Promise<string[]> {
  if (fontFamilies) return fontFamilies;
  const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
  try {
    if (!q) throw new Error("no API");
    const faces = await q();
    fontFamilies = [...new Set(faces.map((f) => f.family))].filter((f) => !f.startsWith(".")).sort((a, b) => a.localeCompare(b));
    if (fontFamilies.length === 0) throw new Error("empty");
    L.info("system fonts listed", { families: fontFamilies.length });
  } catch (err) {
    L.warn("system fonts unavailable, using fallback list", err);
    fontFamilies = FALLBACK_FONTS;
  }
  return fontFamilies;
}

function fontLabel(family: string) {
  return GENERIC_CHOICES().find(([v]) => v === family)?.[1] ?? family.split(",")[0].replace(/["']/g, "");
}

/** A button showing the current font; opens a searchable list rendered in each font. */
function fontPicker(current: string, onPick: (family: string) => void): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "font-picker";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "font-current";
  btn.textContent = fontLabel(current);
  btn.style.fontFamily = cssFamily(current);
  wrap.appendChild(btn);

  btn.addEventListener("click", async () => {
    if (wrap.querySelector(".font-pop")) return closePop();
    const pop = document.createElement("div");
    pop.className = "font-pop";
    const search = document.createElement("input");
    search.placeholder = t("font.search");
    const list = document.createElement("ul");
    pop.append(search, list);
    wrap.appendChild(pop);
    search.focus();
    list.innerHTML = `<li class="muted">${t("font.loading")}</li>`;
    const families = await installedFonts();

    const fill = () => {
      const q = search.value.trim().toLowerCase();
      list.innerHTML = "";
      const entries: [string, string][] = [...GENERIC_CHOICES(), ...families.map((f): [string, string] => [f, f])];
      const shown = entries.filter(([, label]) => !q || label.toLowerCase().includes(q));
      for (const [value, label] of shown.slice(0, 400)) {
        const li = document.createElement("li");
        li.textContent = label;
        li.style.fontFamily = cssFamily(value);
        if (value === current) li.className = "sel";
        li.addEventListener("click", () => {
          closePop();
          btn.textContent = fontLabel(value);
          btn.style.fontFamily = cssFamily(value);
          current = value;
          onPick(value);
        });
        list.appendChild(li);
      }
      if (shown.length === 0) list.innerHTML = `<li class="muted">${t("font.none")}</li>`;
      list.querySelector(".sel")?.scrollIntoView({ block: "center" });
    };
    search.addEventListener("input", fill);
    search.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePop();
      if (e.key === "Enter") (list.querySelector("li:not(.muted)") as HTMLElement | null)?.click();
    });
    fill();
    setTimeout(() => document.addEventListener("pointerdown", outside), 0);
  });

  function outside(e: PointerEvent) {
    if (!wrap.contains(e.target as Node)) closePop();
  }
  function closePop() {
    wrap.querySelector(".font-pop")?.remove();
    document.removeEventListener("pointerdown", outside);
  }
  return wrap;
}

// ---------------------------------------------------------------- label settings panel
function renderLabelPanel() {
  const preset = $<HTMLSelectElement>("size-preset");
  preset.innerHTML = "";
  let matched = false;
  for (const p of LABEL_PRESETS) {
    const v = `${p.widthMm}x${p.lengthMm}`;
    const sel = p.widthMm === doc.widthMm && p.lengthMm === doc.lengthMm;
    matched ||= sel;
    preset.add(new Option(`${p.widthMm} × ${p.lengthMm} mm`, v, false, sel));
  }
  preset.add(new Option(t("label.custom"), "custom", false, !matched));
  $<HTMLInputElement>("size-w").value = String(doc.widthMm);
  $<HTMLInputElement>("size-l").value = String(doc.lengthMm);
  $<HTMLSelectElement>("label-kind").value = doc.labelKind;
  $<HTMLInputElement>("copies").value = String(doc.copies);
  $<HTMLInputElement>("density").value = String(doc.density);
  renderOrientation();
  renderRfidHint();
}

let manualOverride = false;

/** Detected roll: show an info card instead of size/type inputs (those stay one click away). */
function renderRfidHint() {
  const known = pstate.connected ? knownRollSize() : undefined;
  const showCard = !!known && !manualOverride;
  $("roll-card").hidden = !showCard;
  $("label-manual").hidden = showCard;
  $("roll-auto").hidden = !known || !manualOverride;

  const hint = $("rfid-hint");
  hint.hidden = !(pstate.connected && pstate.roll && !known);
  if (!hint.hidden) {
    const left = pstate.roll?.remaining !== undefined ? ` · ${t("label.left", { n: pstate.roll.remaining })}` : "";
    hint.textContent = t("label.unknownRoll") + left;
  }
  if (!known) return;

  $("roll-size").textContent = `${known.widthMm} × ${known.lengthMm} mm`;
  const meta = [kindName(known.kind ?? doc.labelKind)];
  if (pstate.roll?.remaining !== undefined) meta.push(t("label.left", { n: pstate.roll.remaining }));
  $("roll-meta").textContent = meta.join(" · ");
  $("roll-name").textContent = known.name ?? "";
  $("roll-name").title = known.name ?? "";
  $("roll-warn").hidden = known.widthMm === doc.widthMm && known.lengthMm === doc.lengthMm;
}

$("roll-manual").addEventListener("click", () => {
  manualOverride = true;
  renderRfidHint();
});
$("roll-auto").addEventListener("click", () => {
  manualOverride = false;
  lastRfidKey = "";
  syncRollSize();
});
$("roll-apply").addEventListener("click", () => {
  lastRfidKey = "";
  syncRollSize();
});

// Rolls whose tag carries no size (B1): remember the size the user picked for each barcode.
const LS_ROLLS = "niimbot.rollSizes";
type RollSizes = Record<string, { widthMm: number; lengthMm: number; rotation?: Rotation; name?: string; kind?: LabelKind; source?: "cloud" | "user" }>;
// Cloud paperType uses the protocol's LabelType numbers.
const PAPER_TYPE: Record<number, LabelKind> = { 1: "gaps", 2: "black", 3: "continuous", 5: "transparent" };
const kindName = (k: LabelKind) => t(`kind.${k}`);
function rollSizes(): RollSizes {
  try {
    return JSON.parse(localStorage.getItem(LS_ROLLS) || "{}");
  } catch {
    return {};
  }
}
/** Size for the inserted roll: reported by the printer, else remembered by barcode. */
function knownRollSize(): { widthMm: number; lengthMm: number; rotation?: Rotation; name?: string; kind?: LabelKind; source: "printer" | "remembered" } | undefined {
  if (pstate.rfidLabel) return { widthMm: pstate.rfidLabel.widthMm, lengthMm: pstate.rfidLabel.lengthMm, source: "printer" };
  const code = pstate.roll?.barCode;
  const m = code ? rollSizes()[code] : undefined;
  return m ? { ...m, source: "remembered" } : undefined;
}

/** Ask NIIMBOT's cloud about a roll barcode once; the answer is kept in localStorage. */
const lookups = new Set<string>();
async function lookupRoll(barcode: string) {
  if (!desktop || lookups.has(barcode)) return;
  lookups.add(barcode);
  LR.info("cloud lookup", { barcode });
  const r = await desktop.lookupLabel(barcode);
  LR.info("cloud lookup result", { barcode, result: r });
  if (!r) {
    lookups.delete(barcode); // retry on next connect
    toast(t("roll.lookupFailed"), true);
    return;
  }
  // Cloud width × height is the label as the official app shows it; `rotate` turns that into
  // printer orientation. On the B1 the printer-side width runs across the printhead.
  const rot = (((r.rotate % 360) + 360) % 360) as Rotation;
  let across = rot % 180 === 0 ? r.width : r.height;
  let along = rot % 180 === 0 ? r.height : r.width;
  if (across > 50 && along <= 50) [across, along] = [along, across]; // B1 is max 50 mm wide
  const all = rollSizes();
  if (all[barcode]?.source === "user") return; // the user's own correction wins
  all[barcode] = { widthMm: across, lengthMm: along, rotation: [0, 90, 180, 270].includes(rot) ? rot : 0, name: r.name, kind: PAPER_TYPE[r.paperType], source: "cloud" };
  localStorage.setItem(LS_ROLLS, JSON.stringify(all));
  syncRollSize();
}

function applyLabelSize(w: number, l: number) {
  const code = pstate.connected && !pstate.rfidLabel ? pstate.roll?.barCode : undefined;
  if (code) {
    const all = rollSizes();
    all[code] = { ...all[code], widthMm: w, lengthMm: l, source: "user" };
    localStorage.setItem(LS_ROLLS, JSON.stringify(all));
  }
  setLabelSize(doc, w, l);
  commit();
  refreshAll();
}

$("size-preset").addEventListener("change", (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === "custom") return;
  const [w, l] = v.split("x").map(Number);
  applyLabelSize(w, l);
});
for (const id of ["size-w", "size-l"]) {
  $(id).addEventListener("change", () => {
    const w = Number($<HTMLInputElement>("size-w").value);
    const l = Number($<HTMLInputElement>("size-l").value);
    if (w >= 5 && l >= 5) applyLabelSize(w, l);
  });
}
// ---------------------------------------------------------------- orientation (stage bar)
function isLandscape() {
  const { w, h } = designSize(doc);
  return w >= h;
}
function renderOrientation() {
  const land = isLandscape();
  for (const b of $("orient").querySelectorAll<HTMLButtonElement>("button")) {
    b.classList.toggle("active", (b.dataset.orient === "landscape") === land);
  }
}
$("orient").addEventListener("click", (e) => {
  const want = (e.target as HTMLElement).closest("button")?.dataset.orient;
  if (!want || (want === "landscape") === isLandscape()) return;
  // Turn by 90°, keeping any 180° flip the user chose.
  setRotation(doc, ((doc.rotation + 90) % 360) as Rotation);
  commit();
  refreshAll();
});

// Exact-bitmap preview (what the printer gets, in reading orientation).
const previewDlg = $<HTMLDialogElement>("preview-dlg");
$("btn-preview").addEventListener("click", () => {
  renderDesign(doc, design);
  previewDlg.showModal();
  showBitmap("pv-canvas", design, Math.min(900, window.innerWidth - 120), Math.min(560, window.innerHeight - 220));
});
$("pv-close").addEventListener("click", () => previewDlg.close());
$("pv-print").addEventListener("click", () => {
  previewDlg.close();
  openPrintDialog();
});
$("btn-flip").addEventListener("click", () => {
  setRotation(doc, ((doc.rotation + 180) % 360) as Rotation);
  commit();
  refreshAll();
});
$("label-kind").addEventListener("change", (e) => {
  doc.labelKind = (e.target as HTMLSelectElement).value as LabelKind;
  commit();
});
$("copies").addEventListener("change", (e) => {
  doc.copies = Math.max(1, Math.min(99, Number((e.target as HTMLInputElement).value) || 1));
  commit();
});
$("density").addEventListener("change", (e) => {
  doc.density = Number((e.target as HTMLInputElement).value);
  commit();
});

// ---------------------------------------------------------------- add buttons
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-add]")) {
  b.addEventListener("click", () => {
    const { w, h } = designSize(doc);
    const kind = b.dataset.add;
    if (kind === "text") addItem(newText(w, h));
    else if (kind === "qr") addItem(newQr(w, h));
    else if (kind === "barcode") addItem(newBarcode(w, h));
    else if (kind === "box") addItem(newBox(w, h));
    else if (kind === "image") $<HTMLInputElement>("file-image").click();
  });
}
$<HTMLInputElement>("file-image").addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const src = String(reader.result);
    const img = new Image();
    img.onload = () => {
      const { w, h } = designSize(doc);
      addItem(newImage(w, h, src, img.naturalWidth / img.naturalHeight));
    };
    img.src = src;
  };
  reader.readAsDataURL(file);
});

// ---------------------------------------------------------------- templates
function renderTemplates() {
  const sel = $<HTMLSelectElement>("tpl-select");
  sel.innerHTML = "";
  sel.add(new Option(t("hdr.templates"), ""));
  for (const name of Object.keys(templates()).sort((a, b) => a.localeCompare(b, "hu"))) {
    sel.add(new Option(name, name, false, name === doc.name));
  }
}

$("tpl-select").addEventListener("change", (e) => {
  const name = (e.target as HTMLSelectElement).value;
  const t = templates()[name];
  if (!t) return;
  doc = clone(t);
  selectedId = null;
  commit();
  refreshAll();
});
function ask(title: string, value: string): Promise<string | null> {
  const dlg = $<HTMLDialogElement>("ask");
  const input = $<HTMLInputElement>("ask-input");
  $("ask-title").textContent = title;
  input.value = value;
  dlg.returnValue = "";
  dlg.showModal();
  input.select();
  return new Promise((resolve) =>
    dlg.addEventListener("close", () => resolve(dlg.returnValue === "ok" ? input.value : null), { once: true }),
  );
}

$("btn-save").addEventListener("click", async () => {
  const name = await ask(t("tpl.name"), doc.name);
  if (!name) return;
  doc.name = name.trim();
  const all = templates();
  all[doc.name] = clone(doc);
  localStorage.setItem(LS_TEMPLATES, JSON.stringify(all));
  commit();
  renderTemplates();
  toast(t("tpl.saved", { name: doc.name }));
});
$("btn-del-tpl").addEventListener("click", () => {
  const name = $<HTMLSelectElement>("tpl-select").value;
  if (!name) return toast(t("tpl.pickFirst"));
  if (!confirm(t("tpl.confirmDelete", { name }))) return;
  const all = templates();
  delete all[name];
  localStorage.setItem(LS_TEMPLATES, JSON.stringify(all));
  renderTemplates();
});
$("btn-new").addEventListener("click", () => {
  const keep = { widthMm: doc.widthMm, lengthMm: doc.lengthMm, rotation: doc.rotation };
  doc = { ...newDoc(), ...keep, items: [] };
  const { w, h } = designSize(doc);
  doc.items.push(newText(w, h, t("doc.defaultText")));
  selectedId = null;
  commit();
  refreshAll();
});
$("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${doc.name || "cimke"}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$("btn-import").addEventListener("click", () => $<HTMLInputElement>("file-import").click());
$<HTMLInputElement>("file-import").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const d = JSON.parse(await file.text()) as LabelDoc;
    if (!Array.isArray(d.items) || !d.widthMm || !d.lengthMm) throw new Error(t("tpl.notLabel"));
    doc = d;
    selectedId = null;
    commit();
    refreshAll();
  } catch (err) {
    L.warn("import failed", err);
    toast(t("tpl.importFailed", { msg: (err as Error).message }), true);
  }
});

// ---------------------------------------------------------------- printer connection
const picker = $<HTMLDialogElement>("picker");
let pickerCancel: (() => void) | null = null;
let userCancelled = false;

function showPicker(title: string, hint: string, onCancel: () => void) {
  $("picker-title").textContent = title;
  $("picker-hint").textContent = hint;
  $("picker-list").innerHTML = "";
  pickerCancel = onCancel;
  picker.showModal();
}

function fillPicker(list: PickItem[], onPick: (id: string) => void) {
  const ul = $("picker-list");
  ul.innerHTML = "";
  for (const d of list) {
    const li = document.createElement("li");
    if (/^B1|niimbot/i.test(d.name)) li.className = "likely";
    li.innerHTML = `<div class="n"></div><div class="d"></div>`;
    li.querySelector(".n")!.textContent = d.name;
    li.querySelector(".d")!.textContent = d.detail ?? d.id;
    li.addEventListener("click", () => {
      pickerCancel = null;
      picker.close();
      onPick(d.id);
    });
    ul.appendChild(li);
  }
}

$("picker-cancel").addEventListener("click", () => {
  userCancelled = true;
  picker.close();
});
picker.addEventListener("close", () => {
  pickerCancel?.();
  pickerCancel = null;
});

// Bluetooth: scan quietly (status text in the header) and connect on our own when the choice is
// obvious: the printer we used last time, or the only Niimbot-looking device. The device list
// only pops up when we can't decide after a few seconds (several candidates, or nothing found).
const LS_LAST_BT = "niimbot.lastBluetooth";
const LIKELY_PRINTER = /^B1|niimbot/i;
const PICKER_DELAY_MS = 4000;
let pickedBtId: string | null = null;
let btList: PickItem[] = [];
let lastLoggedBt = "";
let searching = false;
let pickerTimer = 0;

function pickBluetooth(id: string) {
  pickedBtId = id;
  clearTimeout(pickerTimer);
  if (picker.open) {
    pickerCancel = null;
    picker.close();
  }
  const name = btList.find((d) => d.id === id)?.name ?? "";
  setStatus(t("status.connectingTo", { name }), "busy");
  desktop!.selectBluetooth(id);
}

function cancelSearch() {
  LC.info("search cancelled by user");
  userCancelled = true;
  clearTimeout(pickerTimer);
  if (picker.open) {
    pickerCancel = null;
    picker.close();
  }
  desktop?.selectBluetooth("");
}

function showBluetoothPicker() {
  if (pickedBtId || picker.open) return;
  LC.info("showing device list", { found: btList.map((d) => d.name) });
  showPicker(t("picker.bt"), "", cancelSearch);
  updateBluetoothPicker();
}

function updateBluetoothPicker() {
  if (!picker.open) return;
  $("picker-hint").textContent = btList.length ? t("picker.choose") : t("picker.notFound");
  fillPicker(btList, pickBluetooth);
}

desktop?.onBluetoothDevices((list) => {
  if (pickedBtId) return; // already chosen for this scan
  btList = list;
  const last = localStorage.getItem(LS_LAST_BT);
  const remembered = list.find((d) => d.id === last);
  const likely = list.filter((d) => LIKELY_PRINTER.test(d.name));
  const auto = remembered ?? (likely.length === 1 ? likely[0] : undefined);
  const names = list.map((d) => d.name);
  if (names.join("|") !== lastLoggedBt) LC.debug("bluetooth devices", { names, remembered: !!remembered, likely: likely.length });
  lastLoggedBt = names.join("|");
  if (auto) {
    LC.info("auto-picked device", { name: auto.name, reason: remembered ? "remembered" : "only likely printer" });
    return pickBluetooth(auto.id);
  }
  updateBluetoothPicker();
});
desktop?.onSerialPorts((list) => {
  fillPicker(list, (id) => desktop.selectSerial(id));
  if (list.length === 0) $("picker-hint").textContent = t("picker.noSerial");
});

async function connect(transport: "bluetooth" | "serial") {
  LC.info("connect clicked", { transport, bridge: !!desktop });
  userCancelled = false;
  pickedBtId = null;
  btList = [];
  lastLoggedBt = "";
  if (desktop) {
    if (transport === "bluetooth") {
      searching = true;
      pickerTimer = window.setTimeout(showBluetoothPicker, PICKER_DELAY_MS);
    } else {
      showPicker(t("picker.serial"), "", () => desktop.selectSerial(""));
    }
  }
  renderPrinter();
  try {
    await printer.connect(transport);
    if (transport === "bluetooth" && pickedBtId) localStorage.setItem(LS_LAST_BT, pickedBtId);
    toast(t("conn.ok"));
  } catch (err) {
    const e = err as Error;
    if (picker.open) {
      pickerCancel = null;
      picker.close();
    }
    (userCancelled ? LC.info : LC.error)(userCancelled ? "connect cancelled" : "connect failed", e);
    if (!userCancelled) toast(t("conn.failed", { msg: `${e.name}: ${e.message}` }), true);
  } finally {
    searching = false;
    clearTimeout(pickerTimer);
    renderPrinter();
  }
}

$("btn-bt").addEventListener("click", () => connect("bluetooth"));
$("btn-usb").addEventListener("click", () => connect("serial"));
$("btn-disc").addEventListener("click", () => (searching ? cancelSearch() : printer.disconnect()));

function setStatus(text: string, cls: "" | "on" | "busy") {
  $("pr-status").textContent = text;
  $("pr-dot").className = "dot " + cls;
}

let lastRfidKey = "";
printer.onChange = (s) => {
  const wasConnected = pstate.connected;
  const marginBefore = pstate.printheadDots;
  pstate = s;
  renderPrinter();
  // Like the phone app: follow the label roll in the printer automatically.
  if (!s.connected) lastRfidKey = "";
  syncRollSize();
  renderRfidHint();
  if (wasConnected !== s.connected || marginBefore !== s.printheadDots) redraw();
};

// Diagnostics are a developer aid: hidden unless toggled (status text click or ⌘/Ctrl+Alt+D).
const LS_DIAG = "niimbot.showDiagnostics";
let showDiag = localStorage.getItem(LS_DIAG) === "1";
function toggleDiag() {
  showDiag = !showDiag;
  localStorage.setItem(LS_DIAG, showDiag ? "1" : "0");
  renderDiag();
}
$("pr-status").addEventListener("click", toggleDiag);
window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === "KeyD") {
    e.preventDefault();
    toggleDiag();
  }
});

function renderDiag() {
  $("diag").hidden = !pstate.connected || !showDiag;
  if ($("diag").hidden) return;
  const replacer = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);
  $("diag-text").textContent = JSON.stringify(
    { detectedLabel: knownRollSize() ?? null, roll: pstate.roll ?? null, ...pstate.debug },
    replacer,
    2,
  );
}
$("diag-reread").addEventListener("click", async () => {
  await printer.refreshLabel();
  toast(t("diag.reread.done"));
});
$("diag-copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("diag-text").textContent ?? "");
  toast(t("diag.copied"));
});

/** Make the document follow the roll in the printer, like the phone app does. */
function syncRollSize() {
  if (!pstate.connected) return;
  const r = knownRollSize();
  if (!r) {
    if (pstate.roll?.barCode) void lookupRoll(pstate.roll.barCode);
    renderRfidHint();
    return;
  }
  const key = `${pstate.roll?.barCode}:${r.widthMm}x${r.lengthMm}`;
  if (key === lastRfidKey) return renderRfidHint();
  if (!lastRfidKey.startsWith(`${pstate.roll?.barCode}:`)) manualOverride = false; // different roll
  lastRfidKey = key;
  if (r.kind) doc.labelKind = r.kind;
  const sizeChanged = r.widthMm !== doc.widthMm || r.lengthMm !== doc.lengthMm;
  if (r.rotation !== undefined && r.rotation !== doc.rotation && sizeChanged) setRotation(doc, r.rotation);
  if (sizeChanged) {
    setLabelSize(doc, r.widthMm, r.lengthMm);
    commit();
    refreshAll();
    const what = r.name ? ` (${r.name})` : "";
    toast(t("roll.detected", { w: r.widthMm, l: r.lengthMm, name: what }));
    LR.info("label size applied", { roll: pstate.roll?.barCode, size: `${r.widthMm}x${r.lengthMm}`, rotation: r.rotation, kind: r.kind, source: r.source });
  }
  renderRfidHint();
}

function renderPrinter() {
  renderDiag();
  const s = pstate;
  $("btn-bt").hidden = s.connected || searching;
  $("btn-usb").hidden = s.connected || searching;
  $("btn-disc").hidden = !s.connected && !searching;
  $("btn-disc").textContent = searching && !s.connected ? t("dlg.cancel") : t("hdr.disconnect");
  if (searching && !s.connected) {
    // Keep "connecting to X" once a device was picked; otherwise we're still looking.
    if (!pickedBtId) setStatus(t("status.searching"), "busy");
    return;
  }
  renderPrintDialog();
  if (!s.connected) return setStatus(t("status.none"), "");
  const parts = [s.model ?? s.deviceName ?? t("status.printer"), s.transport === "bluetooth" ? "BT" : "USB"];
  if (s.battery !== undefined) parts.push(`🔋 ${s.battery}%`);
  if (s.lidClosed === false) parts.push(t("status.lidOpen"));
  if (s.paperInserted === false) parts.push(t("status.noLabel"));
  setStatus(parts.join(" · "), "on");
}

// ---------------------------------------------------------------- printing
printer.onProgress = (pct, text) => {
  const p = $("progress");
  p.hidden = false;
  (p.querySelector(".bar") as HTMLElement).style.width = pct + "%";
  p.querySelector("span")!.textContent = `${text} ${pct < 100 ? pct + "%" : ""}`;
};

const printDlg = $<HTMLDialogElement>("print-dlg");

function renderPrintDialog() {
  if (!printDlg.open) return;
  const s = pstate;
  const known = s.connected ? knownRollSize() : undefined;
  const lines = [
    t("print.label", { w: doc.widthMm, l: doc.lengthMm, kind: kindName(doc.labelKind) }),
    s.connected
      ? t("print.printer", { name: esc(s.model ?? s.deviceName ?? "?") }) + (s.battery !== undefined ? ` · 🔋 ${s.battery}%` : "")
      : t("print.noPrinter"),
  ];
  if (s.roll?.remaining !== undefined) lines.push(t("print.onRoll", { n: s.roll.remaining }));
  $("pd-info").innerHTML = lines.join("<br>");
  $("density-val").textContent = `(${doc.density})`;

  let warn = "";
  if (!s.connected) warn = t("print.warnConnect");
  else if (s.lidClosed === false) warn = t("print.warnLid");
  else if (s.paperInserted === false) warn = t("print.warnNoLabel");
  else if (known && (known.widthMm !== doc.widthMm || known.lengthMm !== doc.lengthMm))
    warn = t("print.warnSize", { w: doc.widthMm, l: doc.lengthMm, rw: known.widthMm, rl: known.lengthMm });
  $("pd-warn").hidden = !warn;
  $("pd-warn").textContent = warn;

  $<HTMLButtonElement>("pd-go").disabled = !s.connected || printing;
  $<HTMLButtonElement>("pd-go").textContent = printing ? t("print.busy") : doc.copies > 1 ? t("print.goN", { n: doc.copies }) : t("print.go");
  $<HTMLButtonElement>("pd-cancel").textContent = printing ? t("dlg.close") : t("dlg.cancel");
}

function openPrintDialog() {
  if (printDlg.open) return;
  renderDesign(doc, design);
  $("progress").hidden = true;
  printDlg.showModal();
  drawPrintPreview();
  renderPrintDialog();
  $<HTMLButtonElement>("pd-go").focus();
}

async function doPrint() {
  if (!printDlg.open) return openPrintDialog();
  if (!pstate.connected || printing) return;
  printing = true;
  renderPrintDialog();
  try {
    renderDesign(doc, design);
    await printer.print(doc, printBitmap());
    toast(t("print.printed"));
    setTimeout(() => printDlg.open && !printing && printDlg.close(), 700);
  } catch (err) {
    toast(t("print.error", { msg: (err as Error).message }), true);
  } finally {
    printing = false;
    renderPrintDialog();
  }
}
$("btn-print").addEventListener("click", openPrintDialog);
$("pd-go").addEventListener("click", doPrint);
$("pd-cancel").addEventListener("click", () => printDlg.close());
for (const id of ["copies", "density"]) $(id).addEventListener("input", () => {
  doc.copies = Math.max(1, Math.min(99, Number($<HTMLInputElement>("copies").value) || 1));
  doc.density = Number($<HTMLInputElement>("density").value);
  renderPrintDialog();
});

// ---------------------------------------------------------------- settings dialog
const settingsDlg = $<HTMLDialogElement>("settings-dlg");
function saveSettings() {
  localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
}
function renderSettings() {
  const sel = $<HTMLSelectElement>("set-lang");
  sel.innerHTML = "";
  sel.add(new Option(t("settings.systemLang", { lang: LANG_NAMES[systemLang()] }), "system"));
  for (const [code, name] of Object.entries(LANG_NAMES)) sel.add(new Option(name, code));
  sel.value = settings.lang;
  for (const b of $("set-theme").querySelectorAll<HTMLButtonElement>("button")) {
    b.classList.toggle("active", b.dataset.themePref === settings.theme);
  }
}
$("btn-settings").addEventListener("click", () => {
  renderSettings();
  settingsDlg.showModal();
});
$("settings-close").addEventListener("click", () => settingsDlg.close());
$("set-lang").addEventListener("change", (e) => {
  settings.lang = (e.target as HTMLSelectElement).value as LangPref;
  L.info("language changed", { pref: settings.lang });
  saveSettings();
  setLang(settings.lang);
  applyStatic();
L.info("renderer start", { settings, lang: getLang(), theme: document.documentElement.dataset.theme, userAgent: navigator.userAgent });
  refreshAll();
  renderSettings();
});
$("set-theme").addEventListener("click", (e) => {
  const pref = (e.target as HTMLElement).closest("button")?.dataset.themePref as ThemePref | undefined;
  if (!pref) return;
  settings.theme = pref;
  L.info("theme changed", { pref });
  saveSettings();
  applyTheme();
  renderSettings();
});

// ---------------------------------------------------------------- diagnostics report
/** Renderer half of the bug report; the main process adds system info and its log file. */
function diagnosticsReport() {
  // The design without embedded images (they can be megabytes and may be private).
  const design = clone(doc);
  for (const it of design.items) if (it.type === "image") it.src = `[image, ${it.src.length} chars]`;
  return sanitize({
    settings,
    ui: {
      lang: getLang(),
      systemLanguages: navigator.languages,
      theme: document.documentElement.dataset.theme,
      userAgent: navigator.userAgent,
      window: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`,
    },
    printer: pstate,
    rollCache: rollSizes(),
    rememberedBluetoothPrinter: !!localStorage.getItem(LS_LAST_BT),
    templates: Object.keys(templates()).length,
    design,
    ...logSnapshot(),
  });
}

$("diag-save").addEventListener("click", async () => {
  if (!desktop) return toast(t("diagnostics.desktopOnly"), true);
  try {
    const path = await desktop.saveDiagnostics(diagnosticsReport());
    if (path) toast(t("diagnostics.saved"));
  } catch (err) {
    L.error("saving diagnostics failed", err);
    toast(t("diagnostics.failed", { msg: (err as Error).message }), true);
  }
});
$("diag-clip").addEventListener("click", async () => {
  if (!desktop) return toast(t("diagnostics.desktopOnly"), true);
  try {
    await desktop.copyDiagnostics(diagnosticsReport());
    toast(t("diag.copied"));
  } catch (err) {
    L.error("copying diagnostics failed", err);
    toast(t("diagnostics.failed", { msg: (err as Error).message }), true);
  }
});
$("diag-logs").addEventListener("click", () => desktop?.openLogs());

// ---------------------------------------------------------------- refresh
function refreshSelection() {
  drawEditor();
  renderItemList();
  renderProps();
}

function refreshAll() {
  renderLabelPanel();
  renderTemplates();
  redraw();
  renderItemList();
  renderProps();
  renderPrinter();
}

refreshAll();
// Fonts may load after first paint; re-render once they're ready.
document.fonts?.ready.then(redraw);
