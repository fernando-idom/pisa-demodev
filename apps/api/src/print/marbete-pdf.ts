import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from '@pdfme/pdf-lib';
import bwipjs from 'bwip-js';
import {
  ISSSTE_DISTRIBUTORS,
  OPL_OPERATORS,
  buildIsssteCode128,
  formatDayMonthYearShort,
  formatIsssteDate,
  formatMonthYearShort,
  sanitizeCode128,
  supportsRestoBadge,
  type DeliveryItem,
  type IsssteDistributor,
  type MarbeteDelivery,
  type MarbeteFormatId,
  type OplImssVariant,
  type PrintMarbeteItem,
  type PrintMarbetesRequest,
} from '@pisa/shared';

export { buildIsssteCode128, formatIsssteDate };

const MM_TO_PT = 72 / 25.4;
const PAGE_W_MM = 6 * 25.4;
const PAGE_H_MM = 4 * 25.4;
const MARGIN_MM = 2.5;
const SLOT_W_MM = 188;
const SLOT_H_MM = 116;
const SCALE_X = (PAGE_W_MM - MARGIN_MM * 2) / SLOT_W_MM;
const SCALE_Y = (PAGE_H_MM - MARGIN_MM * 2) / SLOT_H_MM;

const BLACK = rgb(0, 0, 0);

/** Reemplaza caracteres fuera de WinAnsi para evitar excepciones al escribir texto SAP en PDF. */
function toWinAnsi(value: string): string {
  return value
    .replace(/\r/g, '')
    .replace(/[≤]/g, '<=')
    .replace(/[≥]/g, '>=')
    .replace(/[•·]/g, '-')
    .replace(/[^\x0A\x20-\xFF]/g, ' ');
}

function wrapLines(text: string, font: PDFFont, sizePt: number, maxWidthPt: number): string[] {
  const safe = toWinAnsi(text);
  const out: string[] = [];
  for (const para of safe.split('\n')) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${line} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, sizePt) <= maxWidthPt) {
        line = candidate;
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

interface LabelRenderContext {
  delivery: MarbeteDelivery;
  item: DeliveryItem;
  spec: PrintMarbeteItem;
  format: MarbeteFormatId;
  variant?: string;
  remissionNumber: string;
  supplyOrder: string;
}

interface CanvasHelper {
  box: (x: number, y: number, w: number, h: number, borderMm?: number) => void;
  hline: (x: number, y: number, w: number, thicknessMm?: number) => void;
  txt: (
    x: number,
    y: number,
    w: number,
    h: number,
    value: string,
    opts?: { size?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; lineHeight?: number },
  ) => void;
  barcode: (
    x: number,
    y: number,
    w: number,
    barH: number,
    value: string,
    captionSize?: number,
  ) => Promise<void>;
}

function makeCanvas(
  pdfDoc: PDFDocument,
  page: PDFPage,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  barcodeCache: Map<string, PDFImage>,
): CanvasHelper {
  const ptX = (mm: number) => mm * SCALE_X * MM_TO_PT;
  const ptY = (mm: number) => mm * SCALE_Y * MM_TO_PT;
  const xPt = (x: number) => (MARGIN_MM + x * SCALE_X) * MM_TO_PT;
  const toPdfY = (topMm: number, heightMm = 0) =>
    (PAGE_H_MM - (MARGIN_MM + (topMm + heightMm) * SCALE_Y)) * MM_TO_PT;

  const box = (x: number, y: number, w: number, h: number, borderMm = 0.35) => {
    page.drawRectangle({
      x: xPt(x),
      y: toPdfY(y, h),
      width: ptX(w),
      height: ptY(h),
      borderColor: BLACK,
      borderWidth: ptX(borderMm),
    });
  };

  const hline = (x: number, y: number, w: number, thicknessMm = 0.35) => {
    const yPt = toPdfY(y);
    page.drawLine({
      start: { x: xPt(x), y: yPt },
      end: { x: xPt(x + w), y: yPt },
      thickness: ptX(thicknessMm),
      color: BLACK,
    });
  };

  const txt = (
    x: number,
    y: number,
    w: number,
    h: number,
    value: string,
    opts?: { size?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; lineHeight?: number },
  ) => {
    if (!value) return;
    const size = (opts?.size ?? 9) * SCALE_X;
    const font = opts?.bold ? fontBold : fontRegular;
    const align = opts?.align ?? 'left';
    const lineStepPt = size * (opts?.lineHeight ?? 1.15);
    const maxW = ptX(w);
    const maxH = ptY(h);
    const lines = wrapLines(value, font, size, maxW);

    for (let i = 0; i < lines.length; i += 1) {
      const offsetTopPt = i * lineStepPt;
      if (offsetTopPt + size * 0.8 > maxH + 1) break;
      const line = lines[i];
      const lineW = font.widthOfTextAtSize(line, size);
      let drawX = xPt(x);
      if (align === 'center') drawX += Math.max(0, (maxW - lineW) / 2);
      else if (align === 'right') drawX += Math.max(0, maxW - lineW);

      const baselineY = toPdfY(y) - size * 0.85 - offsetTopPt;
      page.drawText(line, {
        x: drawX,
        y: baselineY,
        size,
        font,
        color: BLACK,
      });
    }
  };

  const barcode = async (
    x: number,
    y: number,
    w: number,
    barH: number,
    value: string,
    captionSize = 8.5,
  ) => {
    const encoded = sanitizeCode128(value);
    let img = barcodeCache.get(encoded);
    if (!img) {
      const png = await bwipjs.toBuffer({
        bcid: 'code128',
        text: encoded,
        scale: 3,
        height: 14,
        includetext: false,
        backgroundcolor: 'FFFFFF',
        barcolor: '000000',
      });
      img = await pdfDoc.embedPng(png);
      barcodeCache.set(encoded, img);
    }

    page.drawImage(img, {
      x: xPt(x),
      y: toPdfY(y, barH),
      width: ptX(w),
      height: ptY(barH),
    });

    const scaledCaption = captionSize * SCALE_X;
    const captionW = fontRegular.widthOfTextAtSize(encoded, scaledCaption);
    const captionX = xPt(x) + Math.max(0, (ptX(w) - captionW) / 2);
    const captionY = toPdfY(y + barH) - scaledCaption * 1.05;
    page.drawText(encoded, {
      x: captionX,
      y: captionY,
      size: scaledCaption,
      font: fontRegular,
      color: BLACK,
    });
  };

  return { box, hline, txt, barcode };
}

async function renderSlot(canvas: CanvasHelper, ctx: LabelRenderContext): Promise<void> {
  const { box, hline, txt, barcode } = canvas;
  const { delivery, item, spec, format, variant, remissionNumber, supplyOrder } = ctx;

  const sanitaryReg = spec.sanitaryReg || item.sanitaryReg || '—';
  const storage = spec.storageCondition || item.storageCondition || 'CONSÉRVESE A NO MÁS DE 30°C.';
  const manufacturer = spec.manufacturer || item.manufacturer || delivery.societyName;
  const ean = spec.barcodeEan || item.barcodeEan || delivery.deliveryNumber;

  box(0, 0, SLOT_W_MM, SLOT_H_MM, 0.45);

  if (format === 'issste') {
    const distKey =
      (variant as IsssteDistributor) in ISSSTE_DISTRIBUTORS
        ? (variant as IsssteDistributor)
        : 'PISA';
    const dist = ISSSTE_DISTRIBUTORS[distKey];
    const force01 = spec.expiryDay01 ?? true;
    const expFormatted = formatIsssteDate(item.expiryDate, force01);
    const compositeCode = buildIsssteCode128(
      item.batch,
      item.manufactureDate,
      item.expiryDate,
      spec.piecesPerLabel,
      force01,
    );

    txt(4, 3, 180, 6, dist.name, { size: 15, bold: true });
    txt(4, 9.2, 180, 4.2, dist.addr, { size: 9.2, bold: true });
    txt(4, 13.4, 180, 4.2, dist.cityRfc, { size: 9.2, bold: true });
    txt(4, 18.2, 180, 7, item.description.slice(0, 95), { size: 14.5, bold: true });
    txt(4, 24.8, 180, 4.2, storage, { size: 8.2 });
    txt(4, 29.2, 180, 4.5, 'PROPIEDAD DEL SECTOR SALUD PROHIBIDA SU VENTA', { size: 9.2, bold: true });
    txt(4, 34, 100, 5, `Reg. No. ${sanitaryReg}`, { size: 10.2, bold: true });

    await barcode(108, 34.5, 72, 16, ean, 8.5);

    txt(4, 41.5, 102, 7, `CLAVE: ${item.materialCode}`, { size: 16.5, bold: true });
    txt(4, 51, 102, 7, `LOTE: ${item.batch}`, { size: 16.5, bold: true });
    txt(4, 60.5, 78, 7, `CANTIDAD: ${spec.piecesPerLabel}`, { size: 16.5, bold: true });
    txt(4, 70.5, 82, 7, `F. CAD.: ${expFormatted}`, { size: 16, bold: true });

    txt(84, 57.5, 100, 4, 'FABRICADO POR:', { size: 7.5, bold: true });
    txt(84, 61.5, 100, 22, manufacturer, { size: 7.2, bold: true, lineHeight: 1.15 });

    await barcode(4, 83.5, 136, 17, compositeCode, 9);
    return;
  }

  if (format === 'imss_bienestar') {
    box(0, 0, 32, 9, 0.35);
    txt(2, 2.2, 28, 5, 'ENTREGA', { size: 8.5, bold: true });
    box(32, 0, 50, 9, 0.35);
    txt(34, 2.2, 46, 5, delivery.deliveryNumber, { size: 10, bold: true });
    if (spec.isResto && supportsRestoBadge(format, variant)) {
      txt(136, 1.8, 48, 6, 'RESTO', { size: 13.5, bold: true, align: 'center' });
    }

    box(0, 9, SLOT_W_MM, 11, 0.35);
    txt(4, 11.2, SLOT_W_MM - 8, 7, 'IMSS-BIENESTAR', { size: 15, bold: true, align: 'center' });

    box(0, 20, 62, 16, 0.35);
    txt(2, 21.5, 58, 5, 'CLAVE', { size: 9, bold: true, align: 'center' });
    txt(2, 28, 58, 6, item.materialCode, { size: 11.5, bold: true, align: 'center' });

    box(62, 20, 64, 16, 0.35);
    txt(64, 21.5, 60, 5, 'LOTE', { size: 9, bold: true, align: 'center' });
    txt(64, 28, 60, 6, item.batch, { size: 11.5, bold: true, align: 'center' });

    box(126, 20, 62, 16, 0.35);
    txt(128, 21.5, 58, 5, 'PIEZAS', { size: 9, bold: true, align: 'center' });
    txt(128, 28, 58, 6, String(spec.piecesPerLabel), { size: 11.5, bold: true, align: 'center' });

    box(0, 36, 48, 9, 0.35);
    txt(2, 38.2, 44, 5, 'ORDEN DE SUMINISTRO', { size: 7.5, bold: true, align: 'center' });
    box(48, 36, 140, 9, 0.35);
    txt(50, 38.2, 136, 5, supplyOrder || delivery.contractNumber, { size: 9.5, bold: true, align: 'center' });

    box(0, 45, SLOT_W_MM, 7, 0.35);
    txt(4, 46.6, SLOT_W_MM - 8, 5, 'DESCRIPCIÓN', { size: 8.5, bold: true, align: 'center' });

    box(0, 52, SLOT_W_MM, 21, 0.35);
    txt(4, 54, SLOT_W_MM - 8, 17, item.description, { size: 7.8, lineHeight: 1.2 });

    box(0, 73, 44, 11, 0.35);
    txt(2, 76.2, 40, 5, 'PROVEEDOR', { size: 8.5, bold: true, align: 'center' });
    box(44, 73, 144, 11, 0.35);
    txt(46, 76.2, 140, 5, delivery.societyName, { size: 10, bold: true, align: 'center' });

    box(0, 84, SLOT_W_MM, 12, 0.35);
    txt(4, 85.2, SLOT_W_MM - 8, 4.5, 'DATOS DE CONSERVACIÓN Y ALMACENAJE', { size: 7.5, bold: true, align: 'center' });
    txt(4, 90, SLOT_W_MM - 8, 5, storage, { size: 9, bold: true, align: 'center' });

    box(0, 96, 42, 10, 0.35);
    txt(2, 98.8, 38, 5, 'FECHA DE FABRICACIÓN', { size: 6.8, bold: true, align: 'center' });
    box(42, 96, 48, 10, 0.35);
    txt(44, 98.8, 44, 5, item.manufactureDate || '—', { size: 9.5, bold: true, align: 'center' });
    box(90, 96, 44, 10, 0.35);
    txt(92, 98.8, 40, 5, 'FECHA DE CADUCIDAD', { size: 6.8, bold: true, align: 'center' });
    box(134, 96, 54, 10, 0.35);
    txt(136, 98.8, 50, 5, item.expiryDate, { size: 9.5, bold: true, align: 'center' });

    txt(4, 108.8, SLOT_W_MM - 8, 5, 'PROPIEDAD DEL SECTOR SALUD, PROHIBIDA SU VENTA.', {
      size: 9,
      bold: true,
      align: 'center',
    });
    return;
  }

  if (format === 'imss_resto') {
    const isMembrete = variant === 'MEMBRETE_PISA';
    if (isMembrete) {
      txt(4, 3.5, 180, 6.5, 'LABORATORIOS PISA S.A DE C.V', { size: 14, bold: true });
      txt(4, 10.5, 180, 4.5, 'AV. ESPAÑA NO. 1840 COL. MODERNA C.P 44190', { size: 8.5, bold: true });
      txt(4, 15, 180, 4.5, 'GUADALAJARA, JAL, MEXICO                 R.F.C. LPI830527KJ2', { size: 8.5, bold: true });
      txt(4, 24, 72, 7, delivery.deliveryNumber, { size: 15, bold: true });
      await barcode(94, 21, 86, 15, ean, 8.5);
      txt(4, 42, 180, 6, 'PROPIEDAD DEL SECTOR SALUD  PROHIBIDA SU VENTA', { size: 11, bold: true });
      txt(4, 51, 180, 12, `PRODUCTO: ${item.description.slice(0, 110)}`, { size: 10.5, bold: true });
      txt(4, 67, 180, 7, `CLAVE: ${item.materialCode}`, { size: 14.5, bold: true });
      txt(4, 78, 180, 7, `NUM. LOTE: ${item.batch}`, { size: 14.5, bold: true });
      txt(4, 89, 180, 7, `CANTIDAD: ${spec.piecesPerLabel}   PIEZAS`, { size: 14.5, bold: true });
      txt(4, 101, 180, 7, `CADUCIDAD: ${formatDayMonthYearShort(item.expiryDate)}`, { size: 14.5, bold: true });
    } else {
      txt(4, 6, 70, 8, delivery.deliveryNumber, { size: 16, bold: true });
      await barcode(82, 4.5, 96, 16, ean, 8.5);
      txt(4, 28, 180, 6.5, 'PROPIEDAD DEL SECTOR SALUD QUEDA PROHIBIDA SU VENTA', { size: 11, bold: true });
      txt(4, 38, 180, 12, `PRODUCTO: ${item.description.slice(0, 110)}`, { size: 10.5, bold: true });
      txt(4, 54, 180, 8, `CLAVE: ${item.materialCode}`, { size: 15, bold: true });
      txt(4, 68, 48, 8, 'NUM. LOTE:', { size: 13.5, bold: true });
      await barcode(54, 64, 86, 16, item.batch, 8.5);
      txt(4, 88, 180, 8, `CANTIDAD: ${spec.piecesPerLabel}   PIEZAS`, { size: 15, bold: true });
      txt(4, 101, 180, 8, `CADUCIDAD: ${formatMonthYearShort(item.expiryDate)}`, { size: 15, bold: true });
    }
    return;
  }

  if (format === 'opl_imss') {
    const oplKey =
      (variant as OplImssVariant) in OPL_OPERATORS
        ? (variant as OplImssVariant)
        : 'SECO_HUEHUETOCA';
    const opl = OPL_OPERATORS[oplKey];
    const effectiveStorage = spec.storageCondition || item.storageCondition || opl.defaultStorage;

    box(0, 0, 74, 28, 0.35);
    txt(3, 2, 68, 4, `ALMACÉN DE DESTINO FINAL (${opl.label}):`, { size: 7, bold: true });
    txt(3, 6.8, 68, 20, `${delivery.destinationName}\n${delivery.effectiveAddress}`, {
      size: 6.8,
      lineHeight: 1.15,
    });

    box(74, 0, 38, 28, 0.35);
    txt(76, 3, 34, 4.5, 'ORDEN DE REPOSICIÓN:', { size: 6.5, bold: true, align: 'center' });
    txt(76, 12, 34, 7, delivery.orderNumber, { size: 10, bold: true, align: 'center' });

    box(112, 0, 36, 28, 0.35);
    txt(114, 3, 32, 4.5, 'REMISIÓN:', { size: 6.5, bold: true, align: 'center' });
    txt(114, 12, 32, 7, remissionNumber || '—', { size: 10, bold: true, align: 'center' });

    box(148, 0, 40, 28, 0.35);
    txt(150, 3, 36, 4.5, 'ENTREGA:', { size: 6.5, bold: true, align: 'center' });
    txt(150, 12, 36, 7, delivery.deliveryNumber, { size: 10, bold: true, align: 'center' });

    box(0, 28, 42, 15, 0.35);
    txt(2, 29.5, 38, 4, 'No. REGISTRO SANITARIO:', { size: 6.5, bold: true, align: 'center' });
    txt(2, 35.5, 38, 6, sanitaryReg, { size: 9, bold: true, align: 'center' });

    box(42, 28, 36, 15, 0.35);
    txt(44, 29.5, 32, 4, 'LOTE:', { size: 6.5, bold: true, align: 'center' });
    txt(44, 35.5, 32, 6, item.batch, { size: 9.5, bold: true, align: 'center' });

    box(78, 28, 55, 15, 0.35);
    txt(80, 29.5, 51, 4, 'FECHA DE FABRICACIÓN:', { size: 6.5, bold: true, align: 'center' });
    txt(80, 35.5, 51, 6, item.manufactureDate || '—', { size: 9.5, bold: true, align: 'center' });

    box(133, 28, 55, 15, 0.35);
    txt(135, 29.5, 51, 4, 'FECHA DE CADUCIDAD:', { size: 6.5, bold: true, align: 'center' });
    txt(135, 35.5, 51, 6, item.expiryDate, { size: 9.5, bold: true, align: 'center' });

    box(0, 43, SLOT_W_MM, 9, 0.35);
    txt(3, 45.2, 52, 5, `CLAVE: ${item.materialCode}`, { size: 9, bold: true });
    txt(57, 45.2, 96, 5, `CONTRATO: ${delivery.contractNumber}`, { size: 8.2, bold: true });
    txt(155, 45.2, 30, 5, `PIEZAS: ${spec.piecesPerLabel}`, { size: 9, bold: true, align: 'right' });

    box(0, 52, SLOT_W_MM, 24, 0.35);
    txt(3, 53.5, SLOT_W_MM - 6, 4, 'DESCRIPCIÓN:', { size: 7, bold: true, align: 'center' });
    txt(3, 58, SLOT_W_MM - 6, 17, item.description, { size: 7, lineHeight: 1.18 });

    box(0, 76, 84, 8, 0.35);
    txt(3, 78.2, 78, 4.5, 'PROPIEDAD DEL SECTOR SALUD, PROHIBIDA SU VENTA.', { size: 7, bold: true });
    box(84, 76, 104, 8, 0.35);
    txt(86, 78.2, 100, 4.5, `DATOS DE CONSERVACIÓN: ${effectiveStorage}`, { size: 7, bold: true });

    box(0, 84, SLOT_W_MM, 10, 0.35);
    txt(3, 85, SLOT_W_MM - 6, 4, 'FABRICANTE:', { size: 6.8, bold: true, align: 'center' });
    txt(3, 89.2, SLOT_W_MM - 6, 4.5, manufacturer.slice(0, 120), { size: 8, bold: true, align: 'center' });

    box(0, 94, SLOT_W_MM, 11, 0.35);
    txt(3, 97, 34, 5, 'DISTRIBUIDO POR:', { size: 7, bold: true });
    txt(
      38,
      95.2,
      146,
      9,
      'LABORATORIOS PISA S.A. DE C.V.  AV. ESPAÑA No.1840 COL. MODERNA C.P. 44190\nGUADALAJARA, JAL., MEXICO   R.F.C. LPI830527KJ2',
      { size: 6.8, lineHeight: 1.2 },
    );

    box(0, 105, SLOT_W_MM, 11, 0.35);
    txt(3, 108, 38, 5, 'OPERADOR LOGÍSTICO:', { size: 7, bold: true });
    txt(42, 106, 142, 9.5, opl.address, { size: 6.2, lineHeight: 1.15 });
    return;
  }

  // Format 5: opd_colectiva (Hospital Civil de Guadalajara)
  txt(5, 5, 178, 8, `CLAVE DEL CATÁLOGO DEL HOSPITAL:  ${item.materialCode}`, { size: 13.5, bold: true });
  txt(5, 15, 178, 7, `CANTIDAD:   ${spec.piecesPerLabel}`, { size: 13, bold: true });
  txt(5, 25, 84, 7, `LOTE:   ${item.batch}`, { size: 13, bold: true });
  txt(92, 25, 90, 6.5, `F. CADUCIDAD:  ${formatMonthYearShort(item.expiryDate)}`, { size: 12, bold: true });
  txt(92, 34, 90, 6.5, `F. FABRICACIÓN:  ${formatMonthYearShort(item.manufactureDate)}`, { size: 12, bold: true });
  txt(92, 43, 90, 6.5, `REG. NO.   ${sanitaryReg}`, { size: 12, bold: true });
  hline(92, 51, 86, 0.45);

  txt(5, 57, 178, 7, 'PROPIEDAD DEL HOSPITAL CIVIL DE GUADALAJARA', { size: 13, bold: true, align: 'center' });
  txt(5, 65, 178, 7, 'PROHIBIDA SU VENTA', { size: 13, bold: true, align: 'center' });
  txt(5, 74, 178, 8, 'LABORATORIOS PISA S.A. DE C.V.', { size: 15, bold: true, align: 'center' });
  txt(5, 86, 178, 25, item.description, { size: 10.5, bold: true, lineHeight: 1.25 });
}

export async function generateMarbetesPdf(
  delivery: MarbeteDelivery,
  req: PrintMarbetesRequest,
): Promise<{ pdfBytes: Uint8Array; totalLabels: number }> {
  const itemMap = new Map(delivery.items.map((it) => [it.lineNumber, it]));
  const expanded: LabelRenderContext[] = [];

  for (const spec of req.items) {
    const item = itemMap.get(spec.lineNumber);
    if (!item) continue;
    for (let c = 0; c < spec.copies; c += 1) {
      expanded.push({
        delivery,
        item,
        spec,
        format: req.format,
        variant: req.variant,
        remissionNumber: req.remissionNumber ?? delivery.remissionNumber ?? '',
        supplyOrder: req.supplyOrder ?? delivery.supplyOrder ?? delivery.contractNumber,
      });
    }
  }

  if (expanded.length === 0) {
    throw new Error('No hay marbetes válidos para generar.');
  }

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const barcodeCache = new Map<string, PDFImage>();

  // 1 marbete por página en etiqueta térmica 4×6 pulgadas (152.4 x 101.6 mm)
  for (const ctx of expanded) {
    const page = pdfDoc.addPage([PAGE_W_MM * MM_TO_PT, PAGE_H_MM * MM_TO_PT]);
    const canvas = makeCanvas(pdfDoc, page, fontRegular, fontBold, barcodeCache);
    await renderSlot(canvas, ctx);
  }

  const pdfBytes = await pdfDoc.save();
  return { pdfBytes, totalLabels: expanded.length };
}
