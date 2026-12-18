// Renders a LabelDoc into a 1-bit (pure black / pure white) canvas.
// The editor shows exactly this bitmap, and the print path rotates/crops this same bitmap,
// so what you see is what the printer gets.
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { designSize, type BarcodeItem, type BoxItem, type ImageItem, type Item, type LabelDoc, type QrItem, type TextItem } from "./model";

const imageCache = new Map<string, HTMLImageElement>();
let onAsyncLoad: () => void = () => {};

export function setRenderInvalidator(fn: () => void) {
  onAsyncLoad = fn;
}

function getImage(src: string): HTMLImageElement | null {
  let img = imageCache.get(src);
  if (!img) {
    img = new Image();
    img.onload = () => onAsyncLoad();
    img.src = src;
    imageCache.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const GENERIC_FONTS = new Set(["system-ui", "sans-serif", "serif", "monospace", "cursive", "fantasy", "ui-monospace", "ui-rounded", "ui-serif", "ui-sans-serif"]);

/** CSS font-family value: plain family names get quoted, lists and generic keywords pass through. */
export function cssFamily(family: string): string {
  if (family.includes(",") || GENERIC_FONTS.has(family) || /^["']/.test(family)) return family;
  return `"${family.replace(/"/g, '\\"')}", system-ui`;
}

export function fontString(it: TextItem, size: number): string {
  return `${it.italic ? "italic " : ""}${it.bold ? "700 " : "400 "}${size}px ${cssFamily(it.fontFamily)}`;
}

/** Largest font size (dots) whose lines all fit the item's box. */
export function fitFontSize(ctx: CanvasRenderingContext2D, it: TextItem): number {
  const lines = it.text.split("\n");
  let lo = 4;
  let hi = Math.max(8, it.h * 2);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    ctx.font = fontString(it, mid);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l || " ").width));
    const height = lines.length * mid * 1.15;
    if (widest <= it.w && height <= it.h) lo = mid;
    else hi = mid;
  }
  return lo;
}

function drawText(ctx: CanvasRenderingContext2D, it: TextItem) {
  const size = it.autoFit ? fitFontSize(ctx, it) : it.fontSize;
  const lines = it.text.split("\n");
  const lineH = size * 1.15;
  ctx.save();
  ctx.beginPath();
  ctx.rect(it.x, it.y, it.w, it.h);
  ctx.clip();
  if (it.invert) {
    ctx.fillStyle = "#000";
    ctx.fillRect(it.x, it.y, it.w, it.h);
  }
  ctx.fillStyle = it.invert ? "#fff" : "#000";
  ctx.font = fontString(it, size);
  ctx.textBaseline = "middle";
  ctx.textAlign = it.align;
  const tx = it.align === "left" ? it.x : it.align === "right" ? it.x + it.w : it.x + it.w / 2;
  const top = it.y + (it.h - lines.length * lineH) / 2 + lineH / 2;
  lines.forEach((line, i) => ctx.fillText(line, tx, top + i * lineH));
  ctx.restore();
}

function drawQr(ctx: CanvasRenderingContext2D, it: QrItem) {
  if (!it.data) return;
  let qr;
  try {
    qr = QRCode.create(it.data, { errorCorrectionLevel: it.ecc });
  } catch {
    return drawError(ctx, it);
  }
  const n = qr.modules.size;
  const box = Math.min(it.w, it.h);
  const cell = Math.max(1, Math.floor(box / n)); // integer module size = crisp print
  const size = cell * n;
  const ox = Math.round(it.x + (it.w - size) / 2);
  const oy = Math.round(it.y + (it.h - size) / 2);
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
}

function drawBarcode(ctx: CanvasRenderingContext2D, it: BarcodeItem) {
  if (!it.data) return;
  const fontSize = Math.max(12, Math.round(it.h * 0.18));
  const opts = { format: it.format, margin: 0, displayValue: false, background: "#ffffff", lineColor: "#000000" };
  try {
    const probe = document.createElement("canvas");
    JsBarcode(probe, it.data, { ...opts, width: 1, height: 10 });
    const modules = probe.width;
    const bar = Math.max(1, Math.floor(it.w / modules)); // whole dots per module = scannable
    const textH = it.showText ? fontSize + 4 : 0;
    const out = document.createElement("canvas");
    JsBarcode(out, it.data, { ...opts, width: bar, height: Math.max(8, it.h - textH) });
    const ox = Math.round(it.x + (it.w - out.width) / 2);
    const oy = Math.round(it.y + (it.h - out.height - textH) / 2);
    ctx.save();
    ctx.imageSmoothingEnabled = false; // bars stay sharp when the editor scales them up
    ctx.drawImage(out, ox, oy);
    ctx.restore();
    if (it.showText) {
      ctx.fillStyle = "#000";
      ctx.font = `${fontSize}px system-ui`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(it.data, it.x + it.w / 2, oy + out.height + 3, it.w);
    }
  } catch {
    drawError(ctx, it);
  }
}

function drawImage(ctx: CanvasRenderingContext2D, it: ImageItem, exact: boolean) {
  const img = getImage(it.src);
  if (!img) return;
  const scale = Math.min(it.w / img.naturalWidth, it.h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  if (!exact) {
    // Editor view: smooth grayscale, the printer has no colour anyway.
    ctx.save();
    ctx.filter = "grayscale(1)";
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, it.x + (it.w - dw) / 2, it.y + (it.h - dh) / 2, dw, dh);
    ctx.restore();
    return;
  }
  const w = Math.max(1, Math.round(it.w));
  const h = Math.max(1, Math.round(it.h));
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const t = tmp.getContext("2d")!;
  t.fillStyle = "#fff";
  t.fillRect(0, 0, w, h);
  t.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const data = t.getImageData(0, 0, w, h);
  if (it.dither) floydSteinberg(data);
  else threshold(data, it.threshold);
  t.putImageData(data, 0, 0);
  ctx.drawImage(tmp, Math.round(it.x), Math.round(it.y));
}

function drawBox(ctx: CanvasRenderingContext2D, it: BoxItem) {
  ctx.beginPath();
  const r = Math.min(it.radius, it.w / 2, it.h / 2);
  if (it.stroke <= 0) {
    ctx.roundRect(it.x, it.y, it.w, it.h, r);
    ctx.fillStyle = "#000";
    ctx.fill();
  } else {
    const s = it.stroke;
    ctx.roundRect(it.x + s / 2, it.y + s / 2, it.w - s, it.h - s, Math.max(0, r - s / 2));
    ctx.lineWidth = s;
    ctx.strokeStyle = "#000";
    ctx.stroke();
  }
}

function drawError(ctx: CanvasRenderingContext2D, it: Item) {
  ctx.save();
  ctx.strokeStyle = "#000";
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(it.x + 0.5, it.y + 0.5, it.w - 1, it.h - 1);
  ctx.restore();
}

function luminance(d: Uint8ClampedArray, i: number) {
  // Transparent pixels count as white.
  const a = d[i + 3] / 255;
  const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return l * a + 255 * (1 - a);
}

function threshold(img: ImageData, t = 128) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = luminance(d, i) < t ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
}

function floydSteinberg(img: ImageData) {
  const { width: w, height: h, data: d } = img;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = luminance(d, i * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const old = g[i];
      const nv = old < 128 ? 0 : 255;
      const err = old - nv;
      g[i] = nv;
      if (x + 1 < w) g[i + 1] += (err * 7) / 16;
      if (y + 1 < h) {
        if (x > 0) g[i + w - 1] += (err * 3) / 16;
        g[i + w] += (err * 5) / 16;
        if (x + 1 < w) g[i + w + 1] += err / 16;
      }
    }
  for (let i = 0; i < w * h; i++) {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g[i];
    d[i * 4 + 3] = 255;
  }
}

/** Render the design (reading orientation) as a pure black/white bitmap. */
/** Draw every item into ctx (in design dots; the caller sets any scale transform). */
export function drawItems(ctx: CanvasRenderingContext2D, doc: LabelDoc, exact: boolean) {
  const { w, h } = designSize(doc);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  for (const it of doc.items) {
    if (it.type === "text") drawText(ctx, it);
    else if (it.type === "qr") drawQr(ctx, it);
    else if (it.type === "barcode") drawBarcode(ctx, it);
    else if (it.type === "image") drawImage(ctx, it, exact);
    else if (it.type === "box") drawBox(ctx, it);
  }
}

/** Render the design (reading orientation) as the exact pure black/white bitmap that gets printed. */
export function renderDesign(doc: LabelDoc, canvas: HTMLCanvasElement = document.createElement("canvas")): HTMLCanvasElement {
  const { w, h } = designSize(doc);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  drawItems(ctx, doc, true);
  const data = ctx.getImageData(0, 0, w, h);
  threshold(data, 160);
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/**
 * Bitmap in printer orientation: design rotated clockwise by doc.rotation, then cropped
 * symmetrically to the printhead width (B1: 384 dots = 48 mm).
 * Row 0 is the edge that leaves the printer first.
 */
export function toPrintBitmap(doc: LabelDoc, design: HTMLCanvasElement, printheadDots: number): HTMLCanvasElement {
  const rot = doc.rotation;
  const pw = rot % 180 === 0 ? design.width : design.height;
  const ph = rot % 180 === 0 ? design.height : design.width;
  const out = document.createElement("canvas");
  const crop = Math.max(0, Math.floor((pw - printheadDots) / 2));
  out.width = pw - crop * 2;
  out.height = ph;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(-crop, 0);
  ctx.translate(pw / 2, ph / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(design, -design.width / 2, -design.height / 2);
  return out;
}

/** Non-printable margin (dots) on each side across the printhead. */
export function printheadMargin(doc: LabelDoc, printheadDots: number): number {
  const across = designSize(doc)[doc.rotation % 180 === 0 ? "w" : "h"];
  return Math.max(0, Math.floor((across - printheadDots) / 2));
}
