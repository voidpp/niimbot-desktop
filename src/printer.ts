// Thin wrapper around niimbluelib: connect over Bluetooth LE or USB serial, track state, print.
import {
  ImageEncoder,
  LabelType,
  NiimbotBluetoothClient,
  NiimbotSerialClient,
  PageColorType,
  type NiimbotAbstractClient,
  type PrinterModelMeta,
} from "@mmote/niimbluelib";
import type { LabelDoc, LabelKind } from "./model";
import { t } from "./i18n";
import { log, tracePacket } from "./log";

const L = log("printer");

export type Transport = "bluetooth" | "serial";

export interface PrinterState {
  connected: boolean;
  transport?: Transport;
  deviceName?: string;
  model?: string;
  battery?: number;
  printheadDots: number;
  /** Label size read from the RFID tag of the inserted roll, if any. */
  rfidLabel?: { widthMm: number; lengthMm: number; raw: unknown };
  /** Identity of the inserted roll (from its RFID tag), even when the printer reports no size. */
  roll?: { barCode: string; serial: string; remaining?: number };
  paperInserted?: boolean;
  lidClosed?: boolean;
  /** Raw data from the printer, for the diagnostics panel. */
  debug: { printerInfo?: unknown; rfid?: unknown; model?: unknown };
}

const LABEL_KIND: Record<LabelKind, LabelType> = {
  gaps: LabelType.WithGaps,
  black: LabelType.Black,
  transparent: LabelType.Transparent,
  continuous: LabelType.Continuous,
};

export class Printer {
  private client: NiimbotAbstractClient | null = null;
  state: PrinterState = { connected: false, printheadDots: 384, debug: {} };
  onChange: (s: PrinterState) => void = () => {};
  onProgress: (pct: number, text: string) => void = () => {};

  private emit() {
    this.onChange({ ...this.state });
  }

  async connect(transport: Transport): Promise<void> {
    await this.disconnect();
    L.info("connect", { transport });
    const client = transport === "bluetooth" ? new NiimbotBluetoothClient() : new NiimbotSerialClient();
    this.client = client;

    // Raw protocol traffic for bug reports (memory only).
    client.on("rawpacketsent", (e) => tracePacket("tx", e.data));
    client.on("rawpacketreceived", (e) => tracePacket("rx", e.data));
    client.on("heartbeatfailed", (e) => L.warn("heartbeat failed", { attempts: e.failedAttempts }));

    client.on("disconnect", () => {
      L.info("disconnected");
      this.state = { connected: false, printheadDots: this.state.printheadDots, debug: {} };
      this.client = null;
      this.emit();
    });
    client.on("printerinfofetched", (e) => {
      L.info("printer info", { info: e.info, meta: client.getModelMetadata(), printTask: client.getPrintTaskType() });
      this.state.battery = e.info.batteryPercents;
      if (e.info.printheadWidth) this.state.printheadDots = e.info.printheadWidth;
      this.state.model = client.getModelMetadata()?.model;
      this.state.debug = { ...this.state.debug, printerInfo: e.info, model: client.getModelMetadata() };
      this.emit();
    });
    client.on("rfidinfofetched", (e) => {
      L.info("rfid info", e.info);
      this.state.debug = { ...this.state.debug, rfid: e.info };
      const tag = e.info.labelRfidInfo;
      this.state.roll =
        tag?.tagPresent && tag.barCode
          ? { barCode: tag.barCode, serial: tag.serialNumber, remaining: tag.allPaper > 0 ? tag.allPaper - tag.usedPaper : undefined }
          : undefined;
      const p = e.info.paperInfo;
      if (p?.valid && p.paperWidth && p.paperHeight) {
        this.state.rfidLabel = { widthMm: p.paperWidth, lengthMm: p.paperHeight, raw: e.info };
      } else if (p?.valid && p.paperWidthPixel && p.paperHeightPixel) {
        this.state.rfidLabel = { widthMm: p.paperWidthPixel / 8, lengthMm: p.paperHeightPixel / 8, raw: e.info };
      } else {
        this.state.rfidLabel = undefined;
      }
      this.emit();
    });
    client.on("heartbeat", (e) => {
      const changed = e.data.paperInserted !== this.state.paperInserted || e.data.lidClosed !== this.state.lidClosed;
      if (changed) L.info("printer state", e.data);
      this.state.paperInserted = e.data.paperInserted;
      this.state.lidClosed = e.data.lidClosed;
      if (changed) this.emit();
    });
    client.on("printprogress", (e) => {
      const pct = Math.round((e.pagePrintProgress + e.pageFeedProgress) / 2);
      L.debug("print progress", { page: e.page, total: e.pagesTotal, print: e.pagePrintProgress, feed: e.pageFeedProgress });
      this.onProgress(pct, t("print.progress", { page: e.page, total: e.pagesTotal }));
    });

    const info = await client.connect();
    L.info("connected", { deviceName: info.deviceName, result: info.result, protocol: client.getPrinterInfo().protocolVersion });
    this.state = {
      ...this.state,
      connected: true,
      transport,
      deviceName: info.deviceName,
      model: client.getModelMetadata()?.model,
    };
    this.emit();
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      try {
        await this.client.disconnect();
      } catch {
        /* already gone */
      }
      this.client = null;
    }
  }

  async refreshLabel(): Promise<void> {
    await this.client?.fetchRfidInfo();
  }

  meta(): PrinterModelMeta | undefined {
    return this.client?.getModelMetadata();
  }

  async print(doc: LabelDoc, bitmap: HTMLCanvasElement): Promise<void> {
    const client = this.client;
    if (!client) throw new Error(t("print.notConnected"));
    const taskName = client.getPrintTaskType() ?? "B1";
    const started = performance.now();
    // The bitmap is already in printer orientation, so no further rotation ("top").
    const encoded = ImageEncoder.encodeCanvas(bitmap, PageColorType.SingleColor, "top");
    const copies = Math.max(1, Math.round(doc.copies));
    const task = client.protocol.newPrintTask(taskName, {
      totalPages: copies,
      density: doc.density,
      labelType: LABEL_KIND[doc.labelKind],
    });
    L.info("print start", {
      task: taskName,
      copies,
      density: doc.density,
      labelKind: doc.labelKind,
      label: `${doc.widthMm}x${doc.lengthMm}mm`,
      rotation: doc.rotation,
      bitmap: `${bitmap.width}x${bitmap.height}`,
      encoded: { cols: encoded.cols, rows: encoded.rows, rowChunks: encoded.rowsData.length },
      printheadDots: this.state.printheadDots,
    });
    const step = async (name: string, fn: () => Promise<unknown>) => {
      L.debug(`print: ${name}`);
      try {
        await fn();
      } catch (err) {
        L.error(`print failed at ${name}`, err);
        throw err;
      }
    };
    this.onProgress(0, t("print.sending"));
    try {
      await step("init", () => task.printInit());
      await step("page", () => task.printPage(encoded, copies));
      await step("wait page", () => task.waitForPageFinished());
      await step("wait finished", () => task.waitForFinished());
      this.onProgress(100, t("print.done"));
      L.info("print done", { ms: Math.round(performance.now() - started) });
    } finally {
      try {
        await task.printEnd();
      } catch (err) {
        L.warn("printEnd failed", err);
      }
    }
  }
}
