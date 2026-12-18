// Renders a LabelDoc into a 1-bit (pure black / pure white) canvas.
// The editor shows exactly this bitmap, and the print path rotates/crops this same bitmap,
// so what you see is what the printer gets.
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { designSize, frameStyle, type BarcodeItem, type BoxItem, type FrameStyle, type ImageItem, type Item, type LabelDoc, type QrItem, type TextItem } from "./model";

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
  drawFrame(ctx, frameStyle(it), it.x, it.y, it.w, it.h, it.stroke, it.radius);
}

/**
 * Draw a frame style into the rectangle, staying inside it. `s` is the line thickness and
 * `d` the corner radius or pattern size, both in canvas units. Also used for the style thumbnails.
 */
export function drawFrame(ctx: CanvasRenderingContext2D, style: FrameStyle, x: number, y: number, w: number, h: number, stroke: number, size: number) {
  if (w < 2 || h < 2) return;
  const s = Math.max(1, Math.min(stroke, w / 4, h / 4));
  const min = Math.min(w, h);
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = "#000";
  ctx.lineWidth = s;
  ctx.lineJoin = "miter";
  ctx.lineCap = "butt";

  // The stroke's centre line runs on the rectangle inset by half the line.
  const inset = (k: number) => ({ X: x + k, Y: y + k, W: w - 2 * k, H: h - 2 * k });
  const { X, Y, W, H } = inset(s / 2);
  const rr = (k: number, r: number) => Math.max(0, Math.min(r - k, (w - 2 * k) / 2, (h - 2 * k) / 2));
  const pattern = Math.max(s * 2, Math.min(size, min / 3));
  const stroke1 = () => ctx.stroke();

  switch (style) {
    case "filled":
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, Math.min(size, min / 2));
      ctx.fill();
      break;

    case "solid":
      ctx.beginPath();
      ctx.roundRect(X, Y, W, H, rr(s / 2, size));
      stroke1();
      break;

    case "double":
    case "thickThin":
    case "stitched": {
      ctx.beginPath();
      ctx.roundRect(X, Y, W, H, rr(s / 2, size));
      stroke1();
      const thin = style === "double" ? s : Math.max(1, s / 2.5);
      const k = s + Math.max(2, s * (style === "stitched" ? 1.2 : 1)) + thin / 2;
      const r = inset(k);
      if (r.W <= 0 || r.H <= 0) break;
      ctx.lineWidth = thin;
      if (style === "stitched") ctx.setLineDash([Math.max(3, s * 2.2), Math.max(2, s * 1.4)]);
      ctx.beginPath();
      ctx.roundRect(r.X, r.Y, r.W, r.H, rr(k, size));
      stroke1();
      break;
    }

    case "dashed":
      ctx.setLineDash([pattern * 1.2, pattern * 0.8]);
      ctx.beginPath();
      ctx.roundRect(X, Y, W, H, rr(s / 2, Math.min(size, s * 3)));
      stroke1();
      break;

    case "dotted":
    case "beads": {
      // Dots spaced evenly around the rectangle, so the corners always get one.
      const big = style === "dotted" ? s * 0.8 : s * 1.1;
      const { X: dx, Y: dy, W: dw, H: dh } = inset(big);
      const gap = Math.max(big * 3, pattern * (style === "dotted" ? 1 : 0.9));
      const nx = Math.max(1, Math.round(dw / gap));
      const ny = Math.max(1, Math.round(dh / gap));
      const pts: [number, number, boolean][] = [];
      for (let i = 0; i < nx; i++) pts.push([dx + (dw * i) / nx, dy, i % 2 === 0], [dx + dw - (dw * i) / nx, dy + dh, i % 2 === 0]);
      for (let i = 0; i < ny; i++) pts.push([dx + dw, dy + (dh * i) / ny, i % 2 === 0], [dx, dy + dh - (dh * i) / ny, i % 2 === 0]);
      ctx.beginPath();
      for (const [px, py, even] of pts) {
        const r = style === "beads" && !even ? big * 0.5 : big;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    }

    case "chamfer": {
      const c = Math.min(pattern, W / 2, H / 2);
      ctx.beginPath();
      ctx.moveTo(X + c, Y);
      ctx.lineTo(X + W - c, Y);
      ctx.lineTo(X + W, Y + c);
      ctx.lineTo(X + W, Y + H - c);
      ctx.lineTo(X + W - c, Y + H);
      ctx.lineTo(X + c, Y + H);
      ctx.lineTo(X, Y + H - c);
      ctx.lineTo(X, Y + c);
      ctx.closePath();
      stroke1();
      break;
    }

    case "inset": {
      // Concave (scooped) corners.
      const c = Math.min(pattern, W / 2, H / 2);
      ctx.beginPath();
      ctx.moveTo(X + c, Y);
      ctx.lineTo(X + W - c, Y);
      ctx.arc(X + W, Y, c, Math.PI, Math.PI / 2, true);
      ctx.lineTo(X + W, Y + H - c);
      ctx.arc(X + W, Y + H, c, (3 * Math.PI) / 2, Math.PI, true);
      ctx.lineTo(X + c, Y + H);
      ctx.arc(X, Y + H, c, 0, -Math.PI / 2, true);
      ctx.lineTo(X, Y + c);
      ctx.arc(X, Y, c, Math.PI / 2, 0, true);
      ctx.closePath();
      stroke1();
      break;
    }

    case "notch":
    case "deco": {
      // Square notches cut into the corners. "deco": a plain outer line around a thin notched one.
      let { X, Y, W, H } = inset(s / 2);
      if (style === "deco") {
        ctx.strokeRect(X, Y, W, H);
        const thin = Math.max(1, s / 2.5);
        ({ X, Y, W, H } = inset(s + Math.max(2, s) + thin / 2));
        ctx.lineWidth = thin;
      }
      if (W <= 0 || H <= 0) break;
      const c = Math.min(pattern, W / 3, H / 3);
      ctx.beginPath();
      ctx.moveTo(X + c, Y);
      ctx.lineTo(X + W - c, Y);
      ctx.lineTo(X + W - c, Y + c);
      ctx.lineTo(X + W, Y + c);
      ctx.lineTo(X + W, Y + H - c);
      ctx.lineTo(X + W - c, Y + H - c);
      ctx.lineTo(X + W - c, Y + H);
      ctx.lineTo(X + c, Y + H);
      ctx.lineTo(X + c, Y + H - c);
      ctx.lineTo(X, Y + H - c);
      ctx.lineTo(X, Y + c);
      ctx.lineTo(X + c, Y + c);
      ctx.closePath();
      stroke1();
      break;
    }

    case "ticket": {
      // Rounded rectangle with a half-round bite out of the middle of each short side.
      const vertical = W < H;
      const n = Math.min(pattern, (vertical ? W : H) / 3);
      const r = Math.min(rr(s / 2, s * 3), n);
      const mx = X + W / 2;
      const my = Y + H / 2;
      ctx.beginPath();
      if (!vertical) {
        ctx.moveTo(X + r, Y);
        ctx.arcTo(X + W, Y, X + W, my, r);
        ctx.lineTo(X + W, my - n);
        ctx.arc(X + W, my, n, -Math.PI / 2, Math.PI / 2, true);
        ctx.arcTo(X + W, Y + H, X, Y + H, r);
        ctx.arcTo(X, Y + H, X, my, r);
        ctx.lineTo(X, my + n);
        ctx.arc(X, my, n, Math.PI / 2, -Math.PI / 2, true);
        ctx.arcTo(X, Y, X + W, Y, r);
      } else {
        ctx.moveTo(X, Y + r);
        ctx.arcTo(X, Y, mx, Y, r);
        ctx.lineTo(mx - n, Y);
        ctx.arc(mx, Y, n, Math.PI, 0, true);
        ctx.arcTo(X + W, Y, X + W, Y + H, r);
        ctx.arcTo(X + W, Y + H, mx, Y + H, r);
        ctx.lineTo(mx + n, Y + H);
        ctx.arc(mx, Y + H, n, 0, Math.PI, true);
        ctx.arcTo(X, Y + H, X, Y, r);
      }
      ctx.closePath();
      stroke1();
      break;
    }

    case "scallop":
    case "wave":
    case "zigzag": {
      // A pattern running along each edge; the rectangle shrinks so its outside bumps stay in bounds.
      const amp = style === "scallop" ? pattern / 2 : pattern / 3;
      const { X: x0, Y: y0, W: ew, H: eh } = inset(s / 2 + amp);
      if (ew <= 0 || eh <= 0) break;
      const x1 = x0 + ew;
      const y1 = y0 + eh;
      // Round up so a scallop's half-circle (segment / 2) never outgrows the margin left for it.
      const nx = Math.max(1, Math.ceil(ew / pattern));
      const ny = Math.max(1, Math.ceil(eh / pattern));
      const sx = ew / nx;
      const sy = eh / ny;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      // Each edge walks clockwise; (ox, oy) points outwards.
      const edge = (ax: number, ay: number, dx: number, dy: number, count: number, seg: number, ox: number, oy: number) => {
        for (let i = 0; i < count; i++) {
          const px = ax + dx * seg * i;
          const py = ay + dy * seg * i;
          const qx = px + dx * seg;
          const qy = py + dy * seg;
          const cx = (px + qx) / 2;
          const cy = (py + qy) / 2;
          if (style === "scallop") {
            const a0 = Math.atan2(py - cy, px - cx);
            ctx.arc(cx, cy, seg / 2, a0, a0 + Math.PI, false);
          } else if (style === "wave") {
            const sign = i % 2 === 0 ? 1 : -1;
            ctx.quadraticCurveTo(cx + ox * amp * 2 * sign, cy + oy * amp * 2 * sign, qx, qy);
          } else {
            ctx.lineTo(cx + ox * amp, cy + oy * amp);
            ctx.lineTo(qx, qy);
          }
        }
      };
      edge(x0, y0, 1, 0, nx, sx, 0, -1);
      edge(x1, y0, 0, 1, ny, sy, 1, 0);
      edge(x1, y1, -1, 0, nx, sx, 0, 1);
      edge(x0, y1, 0, -1, ny, sy, -1, 0);
      ctx.closePath();
      ctx.lineJoin = "round";
      stroke1();
      break;
    }

    case "corners": {
      // Photo corners: only the corners are drawn.
      const L = Math.min(Math.max(pattern * 1.5, min / 5), W / 2.2, H / 2.2);
      const r = Math.min(s * 2, L / 2);
      ctx.beginPath();
      for (const [cx, cy, sx, sy] of [[X, Y, 1, 1], [X + W, Y, -1, 1], [X + W, Y + H, -1, -1], [X, Y + H, 1, -1]]) {
        ctx.moveTo(cx, cy + sy * L);
        ctx.arcTo(cx, cy, cx + sx * L, cy, r);
        ctx.lineTo(cx + sx * L, cy);
      }
      stroke1();
      break;
    }

    case "brackets": {
      // [ … ] on the short ends.
      const vertical = W < H;
      const arm = Math.min(Math.max(pattern, s * 3), (vertical ? H : W) / 4);
      const r = Math.min(s * 2, arm / 2);
      ctx.beginPath();
      if (!vertical) {
        ctx.moveTo(X + arm, Y);
        ctx.arcTo(X, Y, X, Y + H, r);
        ctx.arcTo(X, Y + H, X + arm, Y + H, r);
        ctx.lineTo(X + arm, Y + H);
        ctx.moveTo(X + W - arm, Y);
        ctx.arcTo(X + W, Y, X + W, Y + H, r);
        ctx.arcTo(X + W, Y + H, X + W - arm, Y + H, r);
        ctx.lineTo(X + W - arm, Y + H);
      } else {
        ctx.moveTo(X, Y + arm);
        ctx.arcTo(X, Y, X + W, Y, r);
        ctx.arcTo(X + W, Y, X + W, Y + arm, r);
        ctx.lineTo(X + W, Y + arm);
        ctx.moveTo(X, Y + H - arm);
        ctx.arcTo(X, Y + H, X + W, Y + H, r);
        ctx.arcTo(X + W, Y + H, X + W, Y + H - arm, r);
        ctx.lineTo(X + W, Y + H - arm);
      }
      stroke1();
      break;
    }

    case "banner": {
      // Ribbon with V-cut ends.
      const vertical = W < H;
      const n = Math.min(pattern, (vertical ? H : W) / 4, (vertical ? W : H) / 2);
      ctx.beginPath();
      if (!vertical) {
        ctx.moveTo(X, Y);
        ctx.lineTo(X + W, Y);
        ctx.lineTo(X + W - n, Y + H / 2);
        ctx.lineTo(X + W, Y + H);
        ctx.lineTo(X, Y + H);
        ctx.lineTo(X + n, Y + H / 2);
      } else {
        ctx.moveTo(X, Y);
        ctx.lineTo(X + W / 2, Y + n);
        ctx.lineTo(X + W, Y);
        ctx.lineTo(X + W, Y + H);
        ctx.lineTo(X + W / 2, Y + H - n);
        ctx.lineTo(X, Y + H);
      }
      ctx.closePath();
      stroke1();
      break;
    }

    case "tag": {
      // Luggage tag: pointed end with a hole, rounded corners on the other end.
      const vertical = W < H;
      const p = Math.min(Math.max(pattern, (vertical ? W : H) / 3), (vertical ? H : W) / 3, (vertical ? W : H) / 2);
      const r = Math.min(s * 3, p);
      const hole = Math.max(s, Math.min(vertical ? W : H) * 0.09);
      ctx.beginPath();
      if (!vertical) {
        ctx.moveTo(X + p, Y);
        ctx.arcTo(X + W, Y, X + W, Y + H, r);
        ctx.arcTo(X + W, Y + H, X, Y + H, r);
        ctx.lineTo(X + p, Y + H);
        ctx.lineTo(X, Y + H / 2);
        ctx.closePath();
        ctx.moveTo(X + p * 0.75 + hole, Y + H / 2);
        ctx.arc(X + p * 0.75, Y + H / 2, hole, 0, Math.PI * 2);
      } else {
        ctx.moveTo(X + W, Y + p);
        ctx.arcTo(X + W, Y + H, X, Y + H, r);
        ctx.arcTo(X, Y + H, X, Y, r);
        ctx.lineTo(X, Y + p);
        ctx.lineTo(X + W / 2, Y);
        ctx.closePath();
        ctx.moveTo(X + W / 2 + hole, Y + p * 0.75);
        ctx.arc(X + W / 2, Y + p * 0.75, hole, 0, Math.PI * 2);
      }
      stroke1();
      break;
    }
  }
  ctx.restore();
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
