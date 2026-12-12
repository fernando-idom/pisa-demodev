import { useEffect, useRef, useState } from 'react';
import bwipjs from 'bwip-js/browser';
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
} from '@pisa/shared';

export interface MarbetePreviewItemDraft {
  piecesPerLabel: number;
  isResto: boolean;
  expiryDay01: boolean;
  sanitaryReg: string;
  storageCondition: string;
  manufacturer: string;
  barcodeEan: string;
}

interface MarbetePreviewProps {
  delivery: MarbeteDelivery;
  item: DeliveryItem;
  draft: MarbetePreviewItemDraft;
  format: MarbeteFormatId;
  variant: string;
  remissionNumber: string;
  supplyOrder: string;
}

/** Código de barras Code 128 real (ISO/IEC 15417) renderizado con bwip-js. */
function PreviewBarcode({ value, height = 34 }: { value: string; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const encoded = sanitizeCode128(value);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      bwipjs.toCanvas(canvas, {
        bcid: 'code128',
        text: encoded,
        scale: 2,
        height: Math.max(7, Math.round(height / 3)),
        includetext: false,
        backgroundcolor: 'FFFFFF',
        barcolor: '000000',
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [encoded, height]);

  if (failed) {
    return (
      <div className="border border-dashed border-slate-400 px-2 py-1 text-center font-mono-code text-[10px] text-slate-900">
        {encoded}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      <canvas
        ref={canvasRef}
        className="max-w-full h-auto"
        role="img"
        aria-label={`Código de barras Code 128: ${encoded}`}
      />
      <span className="font-mono-code text-[10px] tracking-wider text-slate-950 mt-0.5">
        {encoded}
      </span>
    </div>
  );
}

export function MarbetePreview({
  delivery,
  item,
  draft,
  format,
  variant,
  remissionNumber,
  supplyOrder,
}: MarbetePreviewProps) {
  const sanitaryReg = draft.sanitaryReg || item.sanitaryReg || '—';
  const storage = draft.storageCondition || item.storageCondition || 'CONSÉRVESE A NO MÁS DE 30°C.';
  const manufacturer = draft.manufacturer || item.manufacturer || delivery.societyName;
  const ean = draft.barcodeEan || item.barcodeEan || delivery.deliveryNumber;

  if (format === 'issste') {
    const dist = ISSSTE_DISTRIBUTORS[(variant as IsssteDistributor) in ISSSTE_DISTRIBUTORS ? (variant as IsssteDistributor) : 'PISA'];
    const composite = buildIsssteCode128(item.batch, item.manufactureDate, item.expiryDate, draft.piecesPerLabel, draft.expiryDay01);

    return (
      <div className="bg-white text-slate-950 border-2 border-slate-900 p-3.5 text-[11px] leading-tight select-none">
        <div>
          <p className="font-bold text-[13px] tracking-tight">{dist.name}</p>
          <p className="text-[9.5px] font-medium">{dist.addr}</p>
          <p className="text-[9.5px] font-medium">{dist.cityRfc}</p>
        </div>

        <p className="font-bold text-[12.5px] mt-1.5 line-clamp-2">{item.description}</p>
        <p className="text-[9.5px] mt-0.5">{storage}</p>
        <p className="font-bold text-[10px] mt-0.5">PROPIEDAD DEL SECTOR SALUD PROHIBIDA SU VENTA</p>

        <div className="grid grid-cols-12 gap-2 mt-1.5 items-start">
          <div className="col-span-7 space-y-1">
            <p className="text-[10.5px] font-semibold">Reg. No. {sanitaryReg}</p>
            <p className="text-[13px] font-bold font-mono-code">CLAVE: {item.materialCode}</p>
            <p className="text-[13px] font-bold font-mono-code">LOTE: {item.batch}</p>
            <p className="text-[13px] font-bold font-mono-code">CANTIDAD: {draft.piecesPerLabel}</p>
            <p className="text-[12.5px] font-bold font-mono-code">
              F. CAD.: {formatIsssteDate(item.expiryDate, draft.expiryDay01)}
            </p>
          </div>
          <div className="col-span-5 space-y-1.5">
            <PreviewBarcode value={ean} height={30} />
            <div className="text-[8px] font-semibold leading-snug pt-0.5">
              <p className="font-bold">FABRICADO POR:</p>
              <p className="break-words">{manufacturer}</p>
            </div>
          </div>
        </div>

        <div className="mt-2 pt-0.5 w-[78%]">
          <PreviewBarcode value={composite} height={36} />
        </div>
      </div>
    );
  }

  if (format === 'imss_bienestar') {
    return (
      <div className="bg-white text-slate-950 border-2 border-slate-900 text-[10.5px] leading-tight select-none">
        <div className="grid grid-cols-12 border-b border-slate-900">
          <div className="col-span-3 border-r border-slate-900 px-2 py-1 font-bold text-[9.5px]">ENTREGA</div>
          <div className="col-span-4 border-r border-slate-900 px-2 py-1 font-bold font-mono-code">{delivery.deliveryNumber}</div>
          <div className="col-span-5 px-2 py-1 text-center font-bold text-[12px]">
            {draft.isResto && supportsRestoBadge(format, variant) ? 'RESTO' : ''}
          </div>
        </div>

        <div className="border-b border-slate-900 py-1.5 text-center font-bold text-[15px] tracking-wide">
          IMSS-BIENESTAR
        </div>

        <div className="grid grid-cols-3 border-b border-slate-900 text-center">
          <div className="border-r border-slate-900 py-1">
            <div className="text-[9px] font-bold">CLAVE</div>
            <div className="font-bold font-mono-code text-[11px] mt-0.5">{item.materialCode}</div>
          </div>
          <div className="border-r border-slate-900 py-1">
            <div className="text-[9px] font-bold">LOTE</div>
            <div className="font-bold font-mono-code text-[11px] mt-0.5">{item.batch}</div>
          </div>
          <div className="py-1">
            <div className="text-[9px] font-bold">PIEZAS</div>
            <div className="font-bold font-mono-code text-[11px] mt-0.5">{draft.piecesPerLabel}</div>
          </div>
        </div>

        <div className="grid grid-cols-12 border-b border-slate-900">
          <div className="col-span-4 border-r border-slate-900 px-2 py-1 text-[8.5px] font-bold text-center">
            ORDEN DE SUMINISTRO
          </div>
          <div className="col-span-8 px-2 py-1 font-bold font-mono-code text-center text-[10px] truncate">
            {supplyOrder || delivery.contractNumber}
          </div>
        </div>

        <div className="border-b border-slate-900 py-0.5 text-center font-bold text-[9.5px]">DESCRIPCIÓN</div>
        <div className="border-b border-slate-900 px-2.5 py-2 text-[9px] leading-snug min-h-12">
          {item.description}
        </div>

        <div className="grid grid-cols-12 border-b border-slate-900">
          <div className="col-span-3 border-r border-slate-900 px-2 py-1.5 font-bold text-center text-[9.5px]">PROVEEDOR</div>
          <div className="col-span-9 px-2 py-1.5 font-bold text-center">{delivery.societyName}</div>
        </div>

        <div className="border-b border-slate-900 px-2 py-1 text-center">
          <div className="text-[8.5px] font-semibold">DATOS DE CONSERVACIÓN Y ALMACENAJE</div>
          <div className="font-bold text-[10px] mt-0.5">{storage}</div>
        </div>

        <div className="grid grid-cols-12 border-b border-slate-900 text-center">
          <div className="col-span-3 border-r border-slate-900 px-1 py-1 text-[8px] font-semibold">FECHA DE FABRICACIÓN</div>
          <div className="col-span-3 border-r border-slate-900 px-1 py-1 font-bold font-mono-code">{item.manufactureDate || '—'}</div>
          <div className="col-span-3 border-r border-slate-900 px-1 py-1 text-[8px] font-semibold">FECHA DE CADUCIDAD</div>
          <div className="col-span-3 px-1 py-1 font-bold font-mono-code">{item.expiryDate}</div>
        </div>

        <div className="py-1 text-center font-bold text-[9.5px]">
          PROPIEDAD DEL SECTOR SALUD, PROHIBIDA SU VENTA.
        </div>
      </div>
    );
  }

  if (format === 'imss_resto') {
    const isMembrete = variant === 'MEMBRETE_PISA';
    return (
      <div className="bg-white text-slate-950 border-2 border-slate-900 p-3.5 text-[11px] leading-tight select-none space-y-2">
        {isMembrete && (
          <div>
            <p className="font-bold text-[13px]">LABORATORIOS PISA S.A DE C.V</p>
            <p className="text-[9.5px]">AV. ESPAÑA NO. 1840 COL. MODERNA C.P 44190</p>
            <p className="text-[9.5px]">GUADALAJARA, JAL, MEXICO · R.F.C. LPI830527KJ2</p>
          </div>
        )}

        <div className="grid grid-cols-12 gap-2 items-center">
          <div className="col-span-5 font-mono-code text-[15px] font-semibold">{delivery.deliveryNumber}</div>
          <div className="col-span-7">
            <PreviewBarcode value={ean} height={28} />
          </div>
        </div>

        <p className="font-bold text-[11px]">
          {isMembrete
            ? 'PROPIEDAD DEL SECTOR SALUD PROHIBIDA SU VENTA'
            : 'PROPIEDAD DEL SECTOR SALUD QUEDA PROHIBIDA SU VENTA'}
        </p>

        <p className="text-[11px] line-clamp-2">
          <span className="font-semibold">PRODUCTO:</span> {item.description}
        </p>
        <p className="text-[13px] font-mono-code">
          <span className="font-sans font-semibold">CLAVE:</span> {item.materialCode}
        </p>

        {isMembrete ? (
          <p className="text-[13px] font-mono-code">
            <span className="font-sans font-semibold">NUM. LOTE:</span> {item.batch}
          </p>
        ) : (
          <div className="flex items-center gap-3">
            <span className="font-semibold text-[12px] shrink-0">NUM. LOTE:</span>
            <div className="w-40">
              <PreviewBarcode value={item.batch} height={26} />
            </div>
          </div>
        )}

        <p className="text-[13px] font-mono-code">
          <span className="font-sans font-semibold">CANTIDAD:</span> {draft.piecesPerLabel} PIEZAS
        </p>
        <p className="text-[13px] font-mono-code">
          <span className="font-sans font-semibold">CADUCIDAD:</span>{' '}
          {isMembrete ? formatDayMonthYearShort(item.expiryDate) : formatMonthYearShort(item.expiryDate)}
        </p>
      </div>
    );
  }

  if (format === 'opl_imss') {
    const opl = OPL_OPERATORS[(variant as OplImssVariant) in OPL_OPERATORS ? (variant as OplImssVariant) : 'SECO_HUEHUETOCA'];
    const effectiveStorage = draft.storageCondition || item.storageCondition || opl.defaultStorage;

    return (
      <div className="bg-white text-slate-950 border-2 border-slate-900 text-[9.5px] leading-tight select-none">
        <div className="grid grid-cols-12 border-b border-slate-900">
          <div className="col-span-5 border-r border-slate-900 p-1.5">
            <div className="font-bold text-[8px]">ALMACÉN DE DESTINO FINAL ({opl.label}):</div>
            <div className="text-[8px] mt-0.5 line-clamp-3">
              {delivery.destinationName} — {delivery.effectiveAddress}
            </div>
          </div>
          <div className="col-span-3 border-r border-slate-900 p-1.5 text-center">
            <div className="font-bold text-[7.5px]">ORDEN DE REPOSICIÓN:</div>
            <div className="font-bold font-mono-code text-[10px] mt-1">{delivery.orderNumber}</div>
          </div>
          <div className="col-span-2 border-r border-slate-900 p-1.5 text-center">
            <div className="font-bold text-[7.5px]">REMISIÓN:</div>
            <div className="font-bold font-mono-code text-[10px] mt-1">{remissionNumber || '—'}</div>
          </div>
          <div className="col-span-2 p-1.5 text-center">
            <div className="font-bold text-[7.5px]">ENTREGA:</div>
            <div className="font-bold font-mono-code text-[10px] mt-1">{delivery.deliveryNumber}</div>
          </div>
        </div>

        <div className="grid grid-cols-4 border-b border-slate-900 text-center">
          <div className="border-r border-slate-900 p-1">
            <div className="text-[7.5px] font-bold">No. REGISTRO SANITARIO:</div>
            <div className="font-bold font-mono-code mt-0.5">{sanitaryReg}</div>
          </div>
          <div className="border-r border-slate-900 p-1">
            <div className="text-[7.5px] font-bold">LOTE:</div>
            <div className="font-bold font-mono-code mt-0.5">{item.batch}</div>
          </div>
          <div className="border-r border-slate-900 p-1">
            <div className="text-[7.5px] font-bold">FECHA DE FABRICACIÓN:</div>
            <div className="font-bold font-mono-code mt-0.5">{item.manufactureDate || '—'}</div>
          </div>
          <div className="p-1">
            <div className="text-[7.5px] font-bold">FECHA DE CADUCIDAD:</div>
            <div className="font-bold font-mono-code mt-0.5">{item.expiryDate}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900 px-2 py-1 font-bold">
          <span className="font-mono-code">CLAVE: {item.materialCode}</span>
          <span className="font-mono-code truncate">CONTRATO: {delivery.contractNumber}</span>
          <span className="font-mono-code">PIEZAS: {draft.piecesPerLabel}</span>
        </div>

        <div className="border-b border-slate-900 px-2 py-1.5">
          <div className="text-center font-bold text-[8px]">DESCRIPCIÓN:</div>
          <div className="text-[8px] line-clamp-3 mt-0.5">{item.description}</div>
        </div>

        <div className="grid grid-cols-12 border-b border-slate-900 text-[8px]">
          <div className="col-span-5 border-r border-slate-900 px-1.5 py-1 font-bold">
            PROPIEDAD DEL SECTOR SALUD, PROHIBIDA SU VENTA.
          </div>
          <div className="col-span-7 px-1.5 py-1 font-bold">
            CONSERVACIÓN: {effectiveStorage}
          </div>
        </div>

        <div className="border-b border-slate-900 px-2 py-1 text-center">
          <span className="font-bold text-[8px]">FABRICANTE: </span>
          <span className="font-semibold">{manufacturer.slice(0, 80)}</span>
        </div>

        <div className="border-b border-slate-900 px-2 py-1 text-[8px]">
          <span className="font-bold">DISTRIBUIDO POR: </span>
          LABORATORIOS PISA S.A. DE C.V. · AV. ESPAÑA No.1840, GUADALAJARA, JAL. · RFC LPI830527KJ2
        </div>

        <div className="px-2 py-1 text-[7.5px]">
          <span className="font-bold">OPERADOR LOGÍSTICO: </span>
          {opl.address}
        </div>
      </div>
    );
  }

  // Format 5: opd_colectiva
  return (
    <div className="bg-white text-slate-950 border-2 border-slate-900 p-3.5 text-[11px] leading-snug select-none">
      <p className="font-bold text-[12.5px] font-mono-code">
        CLAVE DEL CATÁLOGO DEL HOSPITAL: {item.materialCode}
      </p>
      <p className="font-bold text-[12px] font-mono-code mt-1">CANTIDAD: {draft.piecesPerLabel}</p>

      <div className="grid grid-cols-2 gap-2 mt-1.5">
        <p className="font-bold text-[12px] font-mono-code">LOTE: {item.batch}</p>
        <div className="space-y-0.5 font-bold font-mono-code text-[11px]">
          <p>F. CADUCIDAD: {formatMonthYearShort(item.expiryDate)}</p>
          <p>F. FABRICACIÓN: {formatMonthYearShort(item.manufactureDate)}</p>
          <p className="border-b border-slate-900 pb-0.5">REG. NO. {sanitaryReg}</p>
        </div>
      </div>

      <div className="text-center font-bold my-2.5 space-y-0.5">
        <p className="text-[11.5px]">PROPIEDAD DEL HOSPITAL CIVIL DE GUADALAJARA</p>
        <p className="text-[11.5px]">PROHIBIDA SU VENTA</p>
        <p className="text-[13px] tracking-wide">LABORATORIOS PISA S.A. DE C.V.</p>
      </div>

      <p className="font-semibold text-[10px] leading-snug">{item.description}</p>
    </div>
  );
}
