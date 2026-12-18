// Document model for a label design.
//
// Coordinates are in printer dots (B1: 203 dpi = 8 dots/mm) in the *design* orientation,
// i.e. the way the user reads the label. `rotation` says how the design is turned
// (clockwise) to become the bitmap the printer receives.

import { t } from "./i18n";

export const DOTS_PER_MM = 8;

export type Rotation = 0 | 90 | 180 | 270;
export type Align = "left" | "center" | "right";

interface ItemBase {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextItem extends ItemBase {
  type: "text";
  text: string;
  fontFamily: string;
  fontSize: number;
  autoFit: boolean;
  bold: boolean;
  italic: boolean;
  align: Align;
  invert: boolean;
}

export interface QrItem extends ItemBase {
  type: "qr";
  data: string;
  ecc: "L" | "M" | "Q" | "H";
}

export interface BarcodeItem extends ItemBase {
  type: "barcode";
  data: string;
  format: "CODE128" | "EAN13" | "CODE39";
  showText: boolean;
}

export interface ImageItem extends ItemBase {
  type: "image";
  src: string; // data URL
  dither: boolean;
  threshold: number; // 0..255, used when not dithering
}

export const FRAME_STYLES = [
  "solid", "double", "thickThin", "stitched", "dashed", "dotted", "beads",
  "chamfer", "inset", "notch", "deco", "ticket", "scallop", "wave", "zigzag",
  "corners", "brackets", "banner", "tag", "filled",
] as const;
export type FrameStyle = (typeof FRAME_STYLES)[number];

export interface BoxItem extends ItemBase {
  type: "box";
  style?: FrameStyle; // missing in older designs: solid, or filled when stroke is 0
  stroke: number; // line thickness in dots
  radius: number; // corner radius, or the size of the pattern for decorative styles
}

/** Styles where `radius` sizes a pattern (bumps, notches, corner cuts) rather than rounding corners. */
export const PATTERN_STYLES: FrameStyle[] = ["chamfer", "inset", "notch", "deco", "ticket", "scallop", "wave", "zigzag", "corners", "brackets", "banner", "tag", "dashed", "dotted", "beads"];

/** Pattern size / corner radius (dots) a style starts with when picked. */
export const FRAME_DEFAULT_SIZE: Record<FrameStyle, number> = {
  solid: 12, double: 12, thickThin: 10, stitched: 10, dashed: 14, dotted: 10, beads: 16,
  chamfer: 28, inset: 28, notch: 22, deco: 26, ticket: 26, scallop: 18, wave: 26, zigzag: 18,
  corners: 48, brackets: 40, banner: 40, tag: 70, filled: 12,
};

export function frameStyle(it: BoxItem): FrameStyle {
  return it.style ?? (it.stroke <= 0 ? "filled" : "solid");
}

export type Item = TextItem | QrItem | BarcodeItem | ImageItem | BoxItem;

export type LabelKind = "gaps" | "black" | "transparent" | "continuous";

export interface LabelDoc {
  name: string;
  /** Physical label size. widthMm runs across the printhead, lengthMm along the feed. */
  widthMm: number;
  lengthMm: number;
  rotation: Rotation;
  labelKind: LabelKind;
  density: number;
  copies: number;
  items: Item[];
}

export const LABEL_PRESETS: { widthMm: number; lengthMm: number }[] = [
  { widthMm: 50, lengthMm: 20 },
  { widthMm: 50, lengthMm: 25 },
  { widthMm: 50, lengthMm: 30 },
  { widthMm: 50, lengthMm: 50 },
  { widthMm: 50, lengthMm: 80 },
  { widthMm: 40, lengthMm: 20 },
  { widthMm: 40, lengthMm: 30 },
  { widthMm: 40, lengthMm: 60 },
  { widthMm: 40, lengthMm: 80 },
  { widthMm: 30, lengthMm: 15 },
  { widthMm: 30, lengthMm: 20 },
  { widthMm: 25, lengthMm: 15 },
  { widthMm: 20, lengthMm: 10 },
];

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Size of the design canvas in dots (reading orientation). */
export function designSize(doc: LabelDoc): { w: number; h: number } {
  const across = Math.round(doc.widthMm * DOTS_PER_MM);
  const along = Math.round(doc.lengthMm * DOTS_PER_MM);
  return doc.rotation % 180 === 0 ? { w: across, h: along } : { w: along, h: across };
}

export function newDoc(): LabelDoc {
  const doc: LabelDoc = {
    name: t("doc.newName"),
    widthMm: 50,
    lengthMm: 30,
    rotation: 0,
    labelKind: "gaps",
    density: 3,
    copies: 1,
    items: [],
  };
  const { w, h } = designSize(doc);
  doc.items.push(newText(w, h, t("doc.defaultText")));
  return doc;
}

export function newText(dw: number, dh: number, text = t("doc.newText")): TextItem {
  return {
    id: uid(),
    type: "text",
    x: Math.round(dw * 0.08),
    y: Math.round(dh * 0.2),
    w: Math.round(dw * 0.84),
    h: Math.round(dh * 0.6),
    text,
    fontFamily: "system-ui",
    fontSize: 48,
    autoFit: true,
    bold: true,
    italic: false,
    align: "center",
    invert: false,
  };
}

export function newQr(dw: number, dh: number): QrItem {
  const s = Math.round(Math.min(dw, dh) * 0.8);
  return { id: uid(), type: "qr", x: Math.round((dw - s) / 2), y: Math.round((dh - s) / 2), w: s, h: s, data: "https://example.com", ecc: "M" };
}

export function newBarcode(dw: number, dh: number): BarcodeItem {
  return {
    id: uid(),
    type: "barcode",
    x: Math.round(dw * 0.1),
    y: Math.round(dh * 0.2),
    w: Math.round(dw * 0.8),
    h: Math.round(dh * 0.6),
    data: "123456789",
    format: "CODE128",
    showText: true,
  };
}

export function newImage(dw: number, dh: number, src: string, aspect: number): ImageItem {
  let w = Math.round(dw * 0.8);
  let h = Math.round(w / aspect);
  if (h > dh * 0.8) {
    h = Math.round(dh * 0.8);
    w = Math.round(h * aspect);
  }
  return { id: uid(), type: "image", x: Math.round((dw - w) / 2), y: Math.round((dh - h) / 2), w, h, src, dither: true, threshold: 128 };
}

export function newBox(dw: number, dh: number): BoxItem {
  return { id: uid(), type: "box", style: "solid", x: 4, y: 4, w: dw - 8, h: dh - 8, stroke: 3, radius: 12 };
}

/** Turn the design around when the rotation flips between portrait and landscape. */
export function setRotation(doc: LabelDoc, rotation: Rotation): void {
  const before = designSize(doc);
  doc.rotation = rotation;
  const after = designSize(doc);
  if (before.w === after.w) return;
  // Scale item boxes into the new aspect so nothing ends up off the label.
  const sx = after.w / before.w;
  const sy = after.h / before.h;
  for (const it of doc.items) {
    it.x = Math.round(it.x * sx);
    it.w = Math.round(it.w * sx);
    it.y = Math.round(it.y * sy);
    it.h = Math.round(it.h * sy);
    if (it.type === "qr") it.w = it.h = Math.min(it.w, it.h);
  }
}

/** Rescale items when the label size changes. */
export function setLabelSize(doc: LabelDoc, widthMm: number, lengthMm: number): void {
  const before = designSize(doc);
  doc.widthMm = widthMm;
  doc.lengthMm = lengthMm;
  const after = designSize(doc);
  const sx = after.w / before.w;
  const sy = after.h / before.h;
  for (const it of doc.items) {
    it.x = Math.round(it.x * sx);
    it.w = Math.round(it.w * sx);
    it.y = Math.round(it.y * sy);
    it.h = Math.round(it.h * sy);
    if (it.type === "qr") it.w = it.h = Math.min(it.w, it.h);
  }
}
