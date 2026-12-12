import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  ScanBarcode,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import {
  ALLOWED_MARBETE_FORMATS_BY_CLIENT,
  isBienestarOplDestination,
  isOpdCuliacan,
  normalizeUpper,
  supportsRestoBadge,
  type BienestarDeliveryMode,
  type IsssteDistributor,
  type MarbeteDelivery,
  type MarbeteFormatId,
  type NormalizedDelivery,
  type OplImssVariant,
  type PrintMarbeteItem,
} from "@pisa/shared";
import {
  MarbetePreview,
  type MarbetePreviewItemDraft,
} from "../components/MarbetePreview";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Checkbox } from "../components/ui/checkbox";
import { AppDialog } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Skeleton } from "../components/ui/skeleton";
import { StatusBadge } from "../components/ui/status-hex";
import {
  api,
  downloadPdfBlob,
  triggerPdfPrint,
  type PdfResponse,
} from "../lib/api";

interface PrintMarbetesPageProps {
  isMockMode: boolean;
  queuedDeliveries?: NormalizedDelivery[];
  initialDeliveryNumber?: string | null;
  onSelectDelivery?: (deliveryNumber: string) => void;
  onBackToDeliveries?: () => void;
}

interface ItemDraft extends MarbetePreviewItemDraft {
  selected: boolean;
  copies: number;
}

const FORMAT_CATALOG: Array<{
  id: MarbeteFormatId;
  label: string;
  scope: string;
  checklist: string[];
  note?: string;
}> = [
  {
    id: "issste",
    label: "ISSSTE",
    scope: "PISA · IARE · TECNOMED · DIMESA",
    checklist: [
      "Clave del producto",
      "Lote correcto y legible",
      "Fecha de fabricación",
      "Fecha de caducidad (día 01)",
      "Código 128 completo",
      "Fabricado por autorizado",
    ],
    note: "Caducidad con día 01 por solicitud del cliente. Solo se etiqueta caja parcial (menor a caja completa); el marbete ISSSTE no lleva leyenda RESTO.",
  },
  {
    id: "imss_bienestar",
    label: "IMSS-Bienestar",
    scope: "OPL 11 destinos y Directos",
    checklist: [
      "Entrega y Orden de suministro",
      "Clave, Lote y Piezas",
      "Datos de conservación y fechas SAP",
      "Marcar RESTO si aplica en directos",
    ],
    note: "OPL etiquetado completo: Xalapa, Villahermosa, Tarímbaro, Lerma, Toluca, Azcapotzalco, Lagos de Guadalupe, Cd. Victoria, Birmex Huehuetoca, Quintana Roo y Huejotzingo.",
  },
  {
    id: "imss_resto",
    label: "IMSS (Resto)",
    scope: "IMSS resto del país",
    checklist: [
      "Clave y descripción del producto",
      "Número de lote y código de barras",
      "Cantidad de piezas y caducidad",
    ],
  },
  {
    id: "opl_imss",
    label: "OPL IMSS",
    scope: "Huehuetoca · Texcoco · Lagos · Frío",
    checklist: [
      "Remisión coincide con orden de reposición",
      "Destino final y almacén OPL correctos",
      "Datos vigentes (Reg. sanitario y conservación)",
    ],
    note: "Etiquetado completo. Verifica remisión y temperatura (Seco ≤30°C vs Frío 2-8°C) antes de imprimir.",
  },
  {
    id: "opd_colectiva",
    label: "OPD Colectiva",
    scope: "Hospital Civil de Guadalajara",
    checklist: [
      "Clave de catálogo del hospital",
      "Lote y fechas de fab. / cad.",
      "Reg. sanitario, descripción y cantidad",
    ],
    note: "Materiales sin CBSS no se etiquetan y OPD Culiacán no se etiqueta colectivo.",
  },
];

const ISSSTE_VARIANTS: Array<{ id: IsssteDistributor; label: string }> = [
  { id: "PISA", label: "PISA" },
  { id: "IARE", label: "IARE" },
  { id: "TECNOMED", label: "TECNOMED" },
  { id: "DIMESA", label: "DIMESA" },
];

const OPL_VARIANTS: Array<{ id: OplImssVariant; label: string }> = [
  { id: "SECO_HUEHUETOCA", label: "SECO Huehuetoca" },
  { id: "SECO_TEXCOCO", label: "SECO Texcoco" },
  { id: "LAGOS_GUADALUPE", label: "Lagos de Guadalupe" },
  { id: "FRIO_TEXCOCO", label: "FRÍO Texcoco (2-8°C)" },
];

const IMSS_RESTO_VARIANTS = [
  { id: "LOTE_BARCODE", label: "Con código de barras en lote" },
  { id: "MEMBRETE_PISA", label: "Con membrete Laboratorios PiSA" },
] as const;

const BIENESTAR_VARIANTS: Array<{ id: BienestarDeliveryMode; label: string }> =
  [
    { id: "OPL", label: "OPL (Etiquetado completo)" },
    { id: "DIRECTO", label: "Directo" },
  ];

const DEMO_MARBETES = [
  { num: "293299101", tag: "ISSSTE", label: "Metformina + Metilprednisolona" },
  {
    num: "293213562",
    tag: "Bienestar OPL",
    label: "Cisatracurio · OPL Xalapa (2-8°C)",
  },
  {
    num: "293284063",
    tag: "Bienestar Directo",
    label: "Midazolam · Hospital Ajusco Medio",
  },
  { num: "293211387", tag: "OPL IMSS", label: "Bolsas Parenteral · SECO" },
  { num: "293286004", tag: "IMSS Resto", label: "Meropenem 500 mg" },
  { num: "293299202", tag: "OPD", label: "Hospital Civil Guadalajara" },
] as const;

function defaultVariantFor(
  format: MarbeteFormatId,
  data?: MarbeteDelivery,
): string {
  if (format === "issste") {
    const src = normalizeUpper(
      `${data?.societyName ?? ""} ${data?.clientName ?? ""}`,
    );
    if (src.includes("IARE")) return "IARE";
    if (src.includes("TECNOMED")) return "TECNOMED";
    if (src.includes("DIMESA")) return "DIMESA";
    return "PISA";
  }
  if (format === "imss_bienestar") {
    return data &&
      isBienestarOplDestination(
        data.destinationName,
        data.effectiveAddress,
        data.sapClientId,
      )
      ? "OPL"
      : "DIRECTO";
  }
  if (format === "opl_imss") {
    const src = normalizeUpper(
      `${data?.destinationName ?? ""} ${data?.effectiveAddress ?? ""} ${data?.items[0]?.storageCondition ?? ""}`,
    );
    const isCold = src.includes("2-8") || src.includes("FRIO");
    if (src.includes("LAGOS DE GUADALUPE")) return "LAGOS_GUADALUPE";
    if (src.includes("TEXCOCO"))
      return isCold ? "FRIO_TEXCOCO" : "SECO_TEXCOCO";
    if (isCold) return "FRIO_TEXCOCO";
    return "SECO_HUEHUETOCA";
  }
  if (format === "imss_resto") return "LOTE_BARCODE";
  return "";
}

export function PrintMarbetesPage({
  isMockMode,
  queuedDeliveries = [],
  initialDeliveryNumber = null,
  onSelectDelivery,
  onBackToDeliveries,
}: PrintMarbetesPageProps) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<MarbeteDelivery | null>(null);

  const [format, setFormat] = useState<MarbeteFormatId>("issste");
  const [variant, setVariant] = useState<string>("PISA");
  const [remissionNumber, setRemissionNumber] = useState("");
  const [supplyOrder, setSupplyOrder] = useState("");
  const [drafts, setDrafts] = useState<Record<string, ItemDraft>>({});
  const [activeLine, setActiveLine] = useState<string | null>(null);
  const [expandedMetaLine, setExpandedMetaLine] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());

  const [busyAction, setBusyAction] = useState<
    "print" | "preview" | "download" | null
  >(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = useState<PdfResponse | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const lookupSeqRef = useRef(0);
  const loadedDeliveryNumberRef = useRef<string | null>(null);
  loadedDeliveryNumberRef.current = delivery?.deliveryNumber ?? null;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!pdfPreview) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([pdfPreview.blob], { type: "application/pdf" }),
    );
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pdfPreview]);

  const activeCatalog = useMemo(
    () => FORMAT_CATALOG.find((c) => c.id === format) ?? FORMAT_CATALOG[0],
    [format],
  );

  const activeChecklist = useMemo(() => {
    if (format !== "imss_bienestar") return activeCatalog.checklist;
    return [
      ...activeCatalog.checklist.slice(0, 3),
      variant === "OPL"
        ? "Etiquetado completo OPL (sin leyenda RESTO)"
        : "Marcar RESTO si es caja parcial (directo)",
    ];
  }, [activeCatalog, format, variant]);

  const allowedFormats = useMemo(
    () =>
      delivery ? ALLOWED_MARBETE_FORMATS_BY_CLIENT[delivery.clientType] : [],
    [delivery],
  );

  const allowedCatalog = useMemo(
    () => FORMAT_CATALOG.filter((c) => allowedFormats.includes(c.id)),
    [allowedFormats],
  );

  const canMarkResto = supportsRestoBadge(format, variant);
  const opdBlocked =
    format === "opd_colectiva" &&
    Boolean(
      delivery &&
      isOpdCuliacan(delivery.destinationName, delivery.effectiveAddress),
    );

  function hydrateDelivery(data: MarbeteDelivery) {
    setDelivery(data);
    setFormat(data.suggestedFormat);
    setVariant(defaultVariantFor(data.suggestedFormat, data));
    setRemissionNumber(data.remissionNumber ?? "");
    setSupplyOrder(data.supplyOrder ?? data.contractNumber ?? "");
    setCheckedSteps(new Set());
    setExpandedMetaLine(null);
    setPrintError(null);

    const nextDrafts: Record<string, ItemDraft> = {};
    for (const item of data.items) {
      nextDrafts[item.lineNumber] = {
        selected: true,
        copies: 1,
        piecesPerLabel: item.quantity > 0 ? item.quantity : 1,
        isResto: false,
        expiryDay01: true,
        sanitaryReg: item.sanitaryReg ?? "",
        storageCondition: item.storageCondition ?? "",
        manufacturer: item.manufacturer ?? data.societyName,
        barcodeEan: item.barcodeEan ?? "",
      };
    }
    setDrafts(nextDrafts);
    setActiveLine(data.items[0]?.lineNumber ?? null);
  }

  async function lookupDelivery(
    rawNumber: string,
    opts?: { silent?: boolean; notifyParent?: boolean },
  ) {
    const cleaned = rawNumber.trim();
    if (!cleaned) {
      setLookupError("Escanea o escribe un número de entrega de SAP.");
      return;
    }
    const seq = ++lookupSeqRef.current;
    setLoading(true);
    setLookupError(null);
    setPrintError(null);
    try {
      const data = await api.getMarbeteDelivery(cleaned);
      if (seq !== lookupSeqRef.current) return;
      hydrateDelivery(data);
      setQuery("");
      if (opts?.notifyParent) {
        onSelectDelivery?.(data.deliveryNumber);
      }
      if (!opts?.silent) {
        toast.success(`Entrega ${data.deliveryNumber} cargada desde SAP.`);
      }
    } catch (err) {
      if (seq !== lookupSeqRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo consultar la entrega en SAP.";
      setLookupError(msg);
    } finally {
      if (seq === lookupSeqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!initialDeliveryNumber) return;
    if (loadedDeliveryNumberRef.current === initialDeliveryNumber) return;
    void lookupDelivery(initialDeliveryNumber, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDeliveryNumber]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void lookupDelivery(query);
  }

  function clearRestoOnDrafts() {
    setDrafts((prev) => {
      const next: Record<string, ItemDraft> = {};
      for (const [key, value] of Object.entries(prev)) {
        next[key] = value.isResto ? { ...value, isResto: false } : value;
      }
      return next;
    });
  }

  function handleSelectFormat(next: MarbeteFormatId) {
    if (!allowedFormats.includes(next)) return;
    setFormat(next);
    setVariant(defaultVariantFor(next, delivery ?? undefined));
    setCheckedSteps(new Set());
    clearRestoOnDrafts();
  }

  function updateDraft(lineNumber: string, patch: Partial<ItemDraft>) {
    setDrafts((prev) => {
      const current = prev[lineNumber];
      if (!current) return prev;
      return { ...prev, [lineNumber]: { ...current, ...patch } };
    });
  }

  function adjustCopies(lineNumber: string, delta: number) {
    setDrafts((prev) => {
      const current = prev[lineNumber];
      if (!current) return prev;
      const nextCopies = Math.min(200, Math.max(1, current.copies + delta));
      return { ...prev, [lineNumber]: { ...current, copies: nextCopies } };
    });
  }

  const selectedItems = useMemo(() => {
    if (!delivery) return [];
    return delivery.items
      .map((item) => ({ item, draft: drafts[item.lineNumber] }))
      .filter((entry): entry is { item: typeof entry.item; draft: ItemDraft } =>
        Boolean(entry.draft?.selected),
      );
  }, [delivery, drafts]);

  const totalLabels = useMemo(
    () =>
      selectedItems.reduce(
        (sum, entry) => sum + Math.max(0, entry.draft.copies),
        0,
      ),
    [selectedItems],
  );

  const previewItem = useMemo(() => {
    if (!delivery) return null;
    return (
      delivery.items.find((it) => it.lineNumber === activeLine) ??
      delivery.items[0] ??
      null
    );
  }, [delivery, activeLine]);

  function buildRequestPayload() {
    if (!delivery) return null;
    const items: PrintMarbeteItem[] = selectedItems.map(({ item, draft }) => ({
      lineNumber: item.lineNumber,
      copies: draft.copies,
      piecesPerLabel: draft.piecesPerLabel,
      ...(canMarkResto && draft.isResto ? { isResto: true } : {}),
      ...(format === "issste" ? { expiryDay01: draft.expiryDay01 } : {}),
      ...(draft.sanitaryReg.trim()
        ? { sanitaryReg: draft.sanitaryReg.trim() }
        : {}),
      ...(draft.storageCondition.trim()
        ? { storageCondition: draft.storageCondition.trim() }
        : {}),
      ...(draft.manufacturer.trim()
        ? { manufacturer: draft.manufacturer.trim() }
        : {}),
      ...(draft.barcodeEan.trim()
        ? { barcodeEan: draft.barcodeEan.trim() }
        : {}),
    }));

    return {
      deliveryNumber: delivery.deliveryNumber,
      format,
      ...(variant ? { variant } : {}),
      ...(remissionNumber.trim()
        ? { remissionNumber: remissionNumber.trim() }
        : {}),
      ...(supplyOrder.trim() ? { supplyOrder: supplyOrder.trim() } : {}),
      items,
    };
  }

  async function handleGenerate(mode: "print" | "preview" | "download") {
    if (opdBlocked) {
      setPrintError("OPD Culiacán no lleva etiqueta colectiva.");
      return;
    }
    const payload = buildRequestPayload();
    if (!payload || payload.items.length === 0) {
      setPrintError("Selecciona al menos una partida para generar marbetes.");
      return;
    }
    if (totalLabels > 500) {
      setPrintError("El máximo permitido por PDF es de 500 marbetes.");
      return;
    }

    setBusyAction(mode);
    setPrintError(null);
    try {
      const res = await api.printMarbetes(payload);
      if (mode === "preview") {
        setPdfPreview(res);
      } else if (mode === "download") {
        downloadPdfBlob(res.blob, res.filename);
        toast.success(`PDF descargado (${res.totalDocuments} marbetes).`);
      } else {
        const printRes = await triggerPdfPrint(res.blob);
        if (printRes.printed) {
          toast.success(`Enviados ${res.totalDocuments} marbetes a impresión.`);
        } else {
          downloadPdfBlob(res.blob, res.filename);
          toast.info(
            "Se descargó el PDF porque el navegador bloqueó el diálogo de impresión.",
          );
        }
      }
    } catch (err) {
      setPrintError(
        err instanceof Error
          ? err.message
          : "No se pudo generar el PDF de marbetes.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  function handleReset() {
    setDelivery(null);
    setDrafts({});
    setActiveLine(null);
    setLookupError(null);
    setPrintError(null);
    setCheckedSteps(new Set());
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-foreground leading-tight">
            Imprimir marbetes
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Consulta la entrega en SAP, verifica el catálogo de etiqueta y
            define copias por lote en etiquetas de 4×6 pulgadas (1 marbete por
            etiqueta).
          </p>
        </div>

        {(onBackToDeliveries || delivery) && (
          <div className="flex flex-wrap items-center gap-2">
            {onBackToDeliveries && (
              <Button variant="ghost" size="sm" onClick={onBackToDeliveries}>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Volver a entregas</span>
              </Button>
            )}
            {delivery && (
              <Button variant="outline" size="sm" onClick={handleReset}>
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Cambiar entrega</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Barra de captura / escáner SAP */}
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleSearchSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <ScanBarcode
                className="w-5 h-5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Escanea o escribe el número de entrega SAP (ej. 293299101)"
                aria-label="Número de entrega SAP para marbetes"
                className="h-[52px] pl-11 pr-4 text-base font-mono-code"
                disabled={loading}
              />
            </div>
            <Button
              type="submit"
              size="xl"
              variant={delivery ? "outline" : "default"}
              disabled={loading || !query.trim()}
              className="sm:w-44 shrink-0"
            >
              {loading ? "Consultando…" : "Cargar entrega"}
            </Button>
          </div>

          {queuedDeliveries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs font-medium text-muted-foreground mr-1">
                Entregas activas:
              </span>
              {queuedDeliveries.map((queued) => {
                const isCurrent =
                  delivery?.deliveryNumber === queued.deliveryNumber;
                return (
                  <button
                    key={queued.deliveryNumber}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      if (isCurrent) return;
                      void lookupDelivery(queued.deliveryNumber, {
                        silent: true,
                        notifyParent: true,
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                      isCurrent
                        ? "border-primary bg-secondary text-primary font-semibold"
                        : "border-border bg-card-header text-foreground hover:border-primary hover:bg-secondary/60"
                    }`}
                  >
                    <span className="font-mono-code font-semibold">
                      {queued.deliveryNumber}
                    </span>
                    <span className="text-muted-foreground">
                      · {queued.clientType}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {isMockMode && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs font-medium text-muted-foreground mr-1">
                Ejemplos del catálogo:
              </span>
              {DEMO_MARBETES.map((sample) => (
                <button
                  key={sample.num}
                  type="button"
                  onClick={() => void lookupDelivery(sample.num)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card-header px-2.5 py-1 text-xs text-foreground hover:border-primary hover:bg-secondary/60 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="font-mono-code font-semibold text-primary">
                    {sample.num}
                  </span>
                  <span className="text-muted-foreground">· {sample.tag}</span>
                </button>
              ))}
            </div>
          )}

          {lookupError && (
            <Alert variant="destructive">
              <AlertTitle>No se pudo cargar la entrega</AlertTitle>
              <AlertDescription>{lookupError}</AlertDescription>
            </Alert>
          )}
        </form>
      </Card>

      {/* Estado vacío instructivo o carga inicial automática */}
      {!delivery && loading ? (
        <Card
          className="p-6 space-y-3"
          role="status"
          aria-label="Cargando marbetes de la entrega"
        >
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : (
        !delivery && (
          <section
            aria-label="Catálogo de marbetes disponibles"
            className="space-y-3"
          >
            <h2 className="text-base font-bold text-foreground">
              Catálogo de etiquetas 2026 soportado
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {FORMAT_CATALOG.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-xl border border-border bg-card p-4 space-y-1.5"
                >
                  <p className="font-bold text-sm text-foreground">
                    {cat.label}
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {cat.scope}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )
      )}

      {/* Área operativa principal */}
      {delivery && previewItem && drafts[previewItem.lineNumber] && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna izquierda: Configuración y partidas */}
          <div className="lg:col-span-7 space-y-5">
            {/* Resumen de entrega SAP */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono-code text-lg font-bold text-foreground">
                    {delivery.deliveryNumber}
                  </span>
                  <StatusBadge tone="primary" label={delivery.clientType} />
                  {delivery.hasAlternateAddress && (
                    <Badge variant="secondary">Dirección alterna</Badge>
                  )}
                </div>
                <span className="text-xs text-muted-foreground font-mono-code">
                  Contrato: {delivery.contractNumber}
                </span>
              </div>

              <div className="text-xs text-muted-foreground space-y-0.5">
                <p className="font-semibold text-foreground">
                  {delivery.destinationName}
                </p>
                <p>{delivery.effectiveAddress}</p>
              </div>

              {(format === "opl_imss" ||
                format === "imss_resto" ||
                format === "imss_bienestar") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
                  {(format === "opl_imss" ||
                    format === "imss_resto" ||
                    format === "imss_bienestar") && (
                    <div className="space-y-1">
                      <Label htmlFor="marbete-remision" className="text-xs">
                        Número de remisión
                      </Label>
                      <Input
                        id="marbete-remision"
                        value={remissionNumber}
                        onChange={(e) => setRemissionNumber(e.target.value)}
                        placeholder="Ej. 3708852"
                        className="h-9 font-mono-code text-sm"
                      />
                    </div>
                  )}
                  {format === "imss_bienestar" && (
                    <div className="space-y-1">
                      <Label htmlFor="marbete-supply" className="text-xs">
                        Orden de suministro
                      </Label>
                      <Input
                        id="marbete-supply"
                        value={supplyOrder}
                        onChange={(e) => setSupplyOrder(e.target.value)}
                        placeholder="Ej. 012N EF001I03125-108-00 / SAI U250733"
                        className="h-9 font-mono-code text-sm"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Selector de catálogo y variante */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Tipo de marbete
                </h2>
                <span className="text-xs text-muted-foreground">
                  {allowedCatalog.length === 1
                    ? "Determinado por SAP:"
                    : "Sugerido por SAP:"}{" "}
                  <strong className="text-foreground">
                    {
                      FORMAT_CATALOG.find(
                        (c) => c.id === delivery.suggestedFormat,
                      )?.label
                    }
                  </strong>
                </span>
              </div>

              {allowedCatalog.length === 1 ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-primary bg-secondary/70 px-3 py-2.5">
                  <div>
                    <span className="block text-sm font-bold text-primary">
                      {allowedCatalog[0].label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {allowedCatalog[0].scope}
                    </span>
                  </div>
                  <Badge variant="secondary">Fijo por cliente</Badge>
                </div>
              ) : (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  role="radiogroup"
                  aria-label="Formato de marbete"
                >
                  {allowedCatalog.map((cat) => {
                    const active = format === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleSelectFormat(cat.id)}
                        className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? "border-primary bg-secondary text-primary font-semibold"
                            : "border-border bg-card hover:bg-card-header text-foreground"
                        }`}
                      >
                        <span className="block text-xs font-bold leading-snug">
                          {cat.label}
                        </span>
                        <span className="block text-[11px] text-muted-foreground truncate mt-0.5">
                          {cat.id === delivery.suggestedFormat
                            ? "Sugerido"
                            : cat.scope}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Sub-variante según catálogo */}
              {format === "issste" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-muted-foreground mr-1">
                    Distribuidor:
                  </span>
                  {ISSSTE_VARIANTS.map((v) => (
                    <Button
                      key={v.id}
                      type="button"
                      size="sm"
                      variant={variant === v.id ? "secondary" : "outline"}
                      onClick={() => setVariant(v.id)}
                      className={
                        variant === v.id
                          ? "border-primary text-primary font-bold"
                          : ""
                      }
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>
              )}

              {format === "imss_bienestar" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-muted-foreground mr-1">
                    Modalidad:
                  </span>
                  {BIENESTAR_VARIANTS.map((v) => (
                    <Button
                      key={v.id}
                      type="button"
                      size="sm"
                      variant={variant === v.id ? "secondary" : "outline"}
                      onClick={() => {
                        setVariant(v.id);
                        if (v.id === "OPL") clearRestoOnDrafts();
                        setCheckedSteps(new Set());
                      }}
                      className={
                        variant === v.id
                          ? "border-primary text-primary font-bold"
                          : ""
                      }
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>
              )}

              {format === "opl_imss" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-muted-foreground mr-1">
                    Almacén OPL:
                  </span>
                  {OPL_VARIANTS.map((v) => (
                    <Button
                      key={v.id}
                      type="button"
                      size="sm"
                      variant={variant === v.id ? "secondary" : "outline"}
                      onClick={() => setVariant(v.id)}
                      className={
                        variant === v.id
                          ? "border-primary text-primary font-bold"
                          : ""
                      }
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>
              )}

              {format === "imss_resto" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-muted-foreground mr-1">
                    Diseño:
                  </span>
                  {IMSS_RESTO_VARIANTS.map((v) => (
                    <Button
                      key={v.id}
                      type="button"
                      size="sm"
                      variant={variant === v.id ? "secondary" : "outline"}
                      onClick={() => setVariant(v.id)}
                      className={
                        variant === v.id
                          ? "border-primary text-primary font-bold"
                          : ""
                      }
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>
              )}

              {activeCatalog.note && (
                <p className="text-xs text-muted-foreground bg-card-header border border-border rounded-lg px-3 py-2 leading-relaxed">
                  {activeCatalog.note}
                </p>
              )}
            </div>

            {/* Partidas y lotes con copias manuales */}
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 bg-card-header border-b border-border flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Partidas y copias ({delivery.items.length})
                </h2>
                <span className="text-xs text-muted-foreground">
                  Haz clic en una partida para ver su vista previa
                </span>
              </div>

              <div className="divide-y divide-border">
                {delivery.items.map((item) => {
                  const d = drafts[item.lineNumber];
                  if (!d) return null;
                  const isPreviewed =
                    previewItem.lineNumber === item.lineNumber;
                  const isMetaOpen = expandedMetaLine === item.lineNumber;

                  return (
                    <div
                      key={item.lineNumber}
                      onClick={() => setActiveLine(item.lineNumber)}
                      className={`p-4 transition-colors cursor-pointer ${
                        isPreviewed
                          ? "bg-secondary/40"
                          : "hover:bg-card-header/60"
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className="pt-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Checkbox
                              checked={d.selected}
                              onCheckedChange={(checked) =>
                                updateDraft(item.lineNumber, {
                                  selected: Boolean(checked),
                                })
                              }
                              aria-label={`Incluir partida ${item.materialCode}`}
                            />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-code font-bold text-sm text-foreground">
                                {item.materialCode}
                              </span>
                              <span className="font-mono-code text-xs px-1.5 py-0.5 rounded bg-card-header border border-border text-foreground">
                                Lote {item.batch}
                              </span>
                              <span className="font-mono-code text-xs text-muted-foreground">
                                Cad. {item.expiryDate}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground line-clamp-2">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        {/* Controles de piezas y copias */}
                        <div
                          className="flex flex-wrap items-center gap-3 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="space-y-0.5">
                            <Label
                              htmlFor={`pcs-${item.lineNumber}`}
                              className="text-[11px] text-muted-foreground"
                            >
                              Piezas
                            </Label>
                            <Input
                              id={`pcs-${item.lineNumber}`}
                              type="number"
                              min={1}
                              value={d.piecesPerLabel}
                              onChange={(e) =>
                                updateDraft(item.lineNumber, {
                                  piecesPerLabel: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                })
                              }
                              className="h-9 w-20 font-mono-code text-sm text-right"
                            />
                          </div>

                          <div className="space-y-0.5">
                            <Label
                              htmlFor={`copies-${item.lineNumber}`}
                              className="text-[11px] text-muted-foreground"
                            >
                              Copias
                            </Label>
                            <div className="inline-flex items-center">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-9 w-9 rounded-r-none"
                                onClick={() =>
                                  adjustCopies(item.lineNumber, -1)
                                }
                                disabled={d.copies <= 1}
                                aria-label="Reducir copias"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </Button>
                              <Input
                                id={`copies-${item.lineNumber}`}
                                type="number"
                                min={1}
                                max={200}
                                value={d.copies}
                                onChange={(e) =>
                                  updateDraft(item.lineNumber, {
                                    copies: Math.min(
                                      200,
                                      Math.max(1, Number(e.target.value) || 1),
                                    ),
                                  })
                                }
                                className="h-9 w-14 rounded-none border-x-0 font-mono-code text-sm text-center"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-9 w-9 rounded-l-none"
                                onClick={() => adjustCopies(item.lineNumber, 1)}
                                disabled={d.copies >= 200}
                                aria-label="Aumentar copias"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Opciones rápidas por partida (RESTO / Día 01 / Datos técnicos) */}
                      <div
                        className="mt-3 pt-2.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap items-center gap-4">
                          {canMarkResto && (
                            <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                              <Checkbox
                                checked={d.isResto}
                                onCheckedChange={(v) =>
                                  updateDraft(item.lineNumber, {
                                    isResto: Boolean(v),
                                  })
                                }
                              />
                              <span>Marcar como RESTO</span>
                            </label>
                          )}

                          {format === "issste" && (
                            <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                              <Checkbox
                                checked={d.expiryDay01}
                                onCheckedChange={(v) =>
                                  updateDraft(item.lineNumber, {
                                    expiryDay01: Boolean(v),
                                  })
                                }
                              />
                              <span>Forzar día 01 en caducidad</span>
                            </label>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMetaLine(
                              isMetaOpen ? null : item.lineNumber,
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
                        >
                          <SlidersHorizontal
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          <span>Datos regulatorios</span>
                          {isMetaOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {isMetaOpen && (
                        <div
                          className="mt-3 pt-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-3"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {(format === "issste" ||
                            format === "opl_imss" ||
                            format === "opd_colectiva") && (
                            <div className="space-y-1">
                              <Label
                                htmlFor={`reg-${item.lineNumber}`}
                                className="text-xs"
                              >
                                Registro sanitario
                              </Label>
                              <Input
                                id={`reg-${item.lineNumber}`}
                                value={d.sanitaryReg}
                                onChange={(e) =>
                                  updateDraft(item.lineNumber, {
                                    sanitaryReg: e.target.value,
                                  })
                                }
                                placeholder="Ej. 299M2000 SSA IV"
                                className="h-9 text-xs font-mono-code"
                              />
                            </div>
                          )}
                          {(format === "issste" || format === "imss_resto") && (
                            <div className="space-y-1">
                              <Label
                                htmlFor={`ean-${item.lineNumber}`}
                                className="text-xs"
                              >
                                Código de barras producto (EAN)
                              </Label>
                              <Input
                                id={`ean-${item.lineNumber}`}
                                value={d.barcodeEan}
                                onChange={(e) =>
                                  updateDraft(item.lineNumber, {
                                    barcodeEan: e.target.value,
                                  })
                                }
                                placeholder="Ej. 17501125167239"
                                className="h-9 text-xs font-mono-code"
                              />
                            </div>
                          )}
                          {(format === "issste" ||
                            format === "imss_bienestar" ||
                            format === "opl_imss") && (
                            <div className="space-y-1 sm:col-span-2">
                              <Label
                                htmlFor={`stor-${item.lineNumber}`}
                                className="text-xs"
                              >
                                Datos de conservación y almacenaje
                              </Label>
                              <Input
                                id={`stor-${item.lineNumber}`}
                                value={d.storageCondition}
                                onChange={(e) =>
                                  updateDraft(item.lineNumber, {
                                    storageCondition: e.target.value,
                                  })
                                }
                                placeholder="Ej. CONSÉRVESE A NO MÁS DE 30°C."
                                className="h-9 text-xs"
                              />
                            </div>
                          )}
                          {(format === "issste" || format === "opl_imss") && (
                            <div className="space-y-1 sm:col-span-2">
                              <Label
                                htmlFor={`mfg-${item.lineNumber}`}
                                className="text-xs"
                              >
                                Fabricado por
                              </Label>
                              <Input
                                id={`mfg-${item.lineNumber}`}
                                value={d.manufacturer}
                                onChange={(e) =>
                                  updateDraft(item.lineNumber, {
                                    manufacturer: e.target.value,
                                  })
                                }
                                placeholder="Nombre y domicilio del fabricante autorizado"
                                className="h-9 text-xs"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Secuencia de revisión rápida */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Revisión previa ({checkedSteps.size}/{activeChecklist.length})
                </h2>
                {checkedSteps.size === activeChecklist.length && (
                  <StatusBadge tone="success" label="Revisado" />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {activeChecklist.map((step, idx) => {
                  const done = checkedSteps.has(idx);
                  return (
                    <button
                      key={step}
                      type="button"
                      onClick={() =>
                        setCheckedSteps((prev) => {
                          const next = new Set(prev);
                          if (next.has(idx)) next.delete(idx);
                          else next.add(idx);
                          return next;
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                        done
                          ? "border-success-border bg-success-subtle text-success-text font-semibold"
                          : "border-border bg-card-header text-foreground hover:border-primary"
                      }`}
                    >
                      <Check
                        className={`w-3.5 h-3.5 ${done ? "opacity-100" : "opacity-30"}`}
                        aria-hidden="true"
                      />
                      <span>{step}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Columna derecha: Vista previa en vivo y disparo de impresión */}
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Vista previa del marbete
                </h2>
                <span className="font-mono-code text-xs text-muted-foreground">
                  Partida {previewItem.lineNumber} ·{" "}
                  {drafts[previewItem.lineNumber].copies}{" "}
                  {drafts[previewItem.lineNumber].copies === 1
                    ? "copia"
                    : "copias"}
                </span>
              </div>

              <div className="rounded-lg bg-background p-3 border border-border">
                <MarbetePreview
                  delivery={delivery}
                  item={previewItem}
                  draft={drafts[previewItem.lineNumber]}
                  format={format}
                  variant={variant}
                  remissionNumber={remissionNumber}
                  supplyOrder={supplyOrder}
                />
              </div>

              {opdBlocked && (
                <Alert variant="destructive">
                  <AlertTitle>Etiqueta no aplicable</AlertTitle>
                  <AlertDescription>
                    OPD Culiacán no lleva etiqueta colectiva.
                  </AlertDescription>
                </Alert>
              )}

              {printError && (
                <Alert variant="destructive">
                  <AlertTitle>Error al generar PDF</AlertTitle>
                  <AlertDescription>{printError}</AlertDescription>
                </Alert>
              )}

              <div className="pt-2 border-t border-border space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Total:{" "}
                    <strong className="font-mono-code text-foreground">
                      {totalLabels} {totalLabels === 1 ? "marbete" : "marbetes"}
                    </strong>
                  </span>
                  <span className="font-mono-code">
                    {totalLabels}{" "}
                    {totalLabels === 1 ? 'etiqueta 4×6"' : 'etiquetas 4×6"'}
                  </span>
                </div>

                <Button
                  type="button"
                  size="lg"
                  className="w-full"
                  disabled={
                    busyAction !== null || totalLabels === 0 || opdBlocked
                  }
                  onClick={() => void handleGenerate("print")}
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {busyAction === "print"
                      ? "Generando PDF…"
                      : `Imprimir marbetes (${totalLabels})`}
                  </span>
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    disabled={
                      busyAction !== null || totalLabels === 0 || opdBlocked
                    }
                    onClick={() => void handleGenerate("preview")}
                  >
                    <Eye className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {busyAction === "preview" ? "Cargando…" : "Ver PDF real"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    disabled={
                      busyAction !== null || totalLabels === 0 || opdBlocked
                    }
                    onClick={() => void handleGenerate("download")}
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {busyAction === "download" ? "Bajando…" : "Descargar PDF"}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Diálogo nativo de vista previa del PDF real */}
      <AppDialog
        open={Boolean(pdfPreview && previewUrl)}
        onClose={() => setPdfPreview(null)}
        title={
          pdfPreview
            ? `Marbetes — ${pdfPreview.filename}`
            : "Vista previa de marbetes"
        }
        description={
          pdfPreview
            ? `${pdfPreview.totalDocuments} marbetes generados · SHA-256 ${pdfPreview.sha256.slice(0, 12)}`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {previewUrl && pdfPreview && (
          <div className="space-y-3">
            <iframe
              src={previewUrl}
              title="Vista previa PDF de marbetes"
              className="w-full h-[65vh] rounded-lg border border-border bg-white"
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  downloadPdfBlob(pdfPreview.blob, pdfPreview.filename)
                }
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Descargar</span>
              </Button>
              <Button
                onClick={() => {
                  void triggerPdfPrint(pdfPreview.blob);
                }}
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Imprimir</span>
              </Button>
            </div>
          </div>
        )}
      </AppDialog>
    </div>
  );
}
