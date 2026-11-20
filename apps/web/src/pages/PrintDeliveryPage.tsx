import type React from 'react';
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Printer,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  DocumentTemplateId,
  NormalizedDelivery,
  ShiftRepresentative,
} from '@pisa/shared';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { ConfirmDialog } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Skeleton } from '../components/ui/skeleton';
import { StatusBadge } from '../components/ui/status-hex';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from '../components/ui/table';
import {
  ApiError,
  api,
  downloadPdfBlob,
  openPdfInNewTab,
  triggerPdfPrint,
  type PdfResponse,
} from '../lib/api';

export interface PrintDeliveryPageProps {
  deliveries: NormalizedDelivery[];
  setDeliveries: React.Dispatch<React.SetStateAction<NormalizedDelivery[]>>;
  selected: Set<string>;
  setSelected: React.Dispatch<React.SetStateAction<Set<string>>>;
  printedNumbers: Set<string>;
  onMarkPrinted: (deliveryNumbers: string[]) => void;
  recentDeliveries: string[];
  onAddRecent: (deliveryNumbers: string[]) => void;
  isMockMode: boolean;
  activeShift: ShiftRepresentative | null;
  healthStatus: 'loading' | 'ok' | 'offline';
  onRetryHealth: () => void;
}

interface LookupError {
  deliveryNumber: string;
  code: string;
  message: string;
}

const DEMO_SAMPLES = [
  { num: '0080412377', tag: 'IMSS · Dir. alterna' },
  { num: '0080412380', tag: 'IMSS · Oriente' },
  { num: '0080412401', tag: 'Bienestar · Dir. alterna' },
  { num: '0080412405', tag: 'Bienestar · Texcoco' },
] as const;

function normalizeDeliveryToken(value: string): string {
  const trimmed = value.trim();
  return /^\d{1,10}$/.test(trimmed) ? trimmed.padStart(10, '0') : trimmed;
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function PrintDeliveryPage({
  deliveries,
  setDeliveries,
  selected,
  setSelected,
  printedNumbers,
  onMarkPrinted,
  recentDeliveries,
  onAddRecent,
  isMockMode,
  activeShift,
  healthStatus,
  onRetryHealth,
}: PrintDeliveryPageProps) {
  const [query, setQuery] = useState('');
  const [lookupErrors, setLookupErrors] = useState<LookupError[]>([]);
  const [printError, setPrintError] = useState<string | null>(null);
  const [printFallbackUrl, setPrintFallbackUrl] = useState<string | null>(null);
  const [busyLookup, setBusyLookup] = useState(false);
  const [busyPrint, setBusyPrint] = useState<string | null>(null);
  const [expandedSet, setExpandedSet] = useState<Set<string>>(new Set());
  const [singleCollapsed, setSingleCollapsed] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOrdered = deliveries.filter((d) => selected.has(d.deliveryNumber));
  const totalDocumentsCount = selectedOrdered.reduce(
    (sum, d) => sum + d.availableDocuments.length,
    0,
  );
  const singleDeliveryNumber = deliveries.length === 1 ? deliveries[0].deliveryNumber : null;

  useEffect(() => {
    setSingleCollapsed(false);
  }, [singleDeliveryNumber]);

  const shortcutRef = useRef({
    canPrint: false,
    triggerPrint: () => {},
  });
  shortcutRef.current = {
    canPrint: selectedOrdered.length > 0 && busyPrint === null,
    triggerPrint: () => {
      void handleBatchAction('print');
    },
  };

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;

      if (e.key === 'F2') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') {
        if (shortcutRef.current.canPrint) {
          e.preventDefault();
          shortcutRef.current.triggerPrint();
        }
        return;
      }

      if (e.key === 'Escape') {
        setQuery('');
        inputRef.current?.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  async function addDeliveries(rawInput: string) {
    if (busyLookup) return;

    const rawTokens = rawInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawTokens.length === 0) return;

    // Deduplicate tokens within the same paste/scan before checking loaded deliveries.
    const seenTokens = new Set<string>();
    const uniqueTokens: string[] = [];
    for (const token of rawTokens) {
      const normalized = normalizeDeliveryToken(token);
      if (seenTokens.has(normalized)) continue;
      seenTokens.add(normalized);
      uniqueTokens.push(token);
    }

    const existingByExact = new Map<string, NormalizedDelivery>();
    const existingByNormalized = new Map<string, NormalizedDelivery>();
    for (const d of deliveries) {
      existingByExact.set(d.deliveryNumber, d);
      existingByNormalized.set(normalizeDeliveryToken(d.deliveryNumber), d);
    }

    const matchedExisting: NormalizedDelivery[] = [];
    const toFetch: string[] = [];
    for (const token of uniqueTokens) {
      const match =
        existingByExact.get(token) ?? existingByNormalized.get(normalizeDeliveryToken(token));
      if (match) {
        matchedExisting.push(match);
      } else {
        toFetch.push(token);
      }
    }

    if (matchedExisting.length > 0) {
      setSelected((prev) => {
        const next = new Set(prev);
        for (const match of matchedExisting) next.add(match.deliveryNumber);
        return next;
      });
      for (const match of matchedExisting) {
        toast.info(`La entrega ${match.deliveryNumber} ya está en la lista`);
      }
    }

    if (toFetch.length === 0) {
      setQuery('');
      inputRef.current?.focus();
      return;
    }

    setBusyLookup(true);
    setLookupErrors([]);
    setPrintError(null);

    try {
      const res = await api.lookupDeliveries(toFetch);
      if (res.found.length > 0) {
        setDeliveries((prev) => {
          const map = new Map(prev.map((d) => [d.deliveryNumber, d]));
          for (const d of res.found) map.set(d.deliveryNumber, d);
          return Array.from(map.values());
        });
        setSelected((prev) => {
          const next = new Set(prev);
          for (const d of res.found) next.add(d.deliveryNumber);
          return next;
        });
        onAddRecent(res.found.map((d) => d.deliveryNumber));
      }
      if (res.errors.length > 0) {
        setLookupErrors(
          res.errors.map((e) => ({
            deliveryNumber: e.deliveryNumber,
            code: e.code,
            message: e.message,
          })),
        );
      }
      setQuery('');
      inputRef.current?.focus();
    } catch (err: unknown) {
      setLookupErrors([
        {
          deliveryNumber: toFetch.join(', '),
          code: err instanceof ApiError ? String(err.status) : 'ERROR',
          message: getErrorMessage(err, 'Error al consultar SAP.'),
        },
      ]);
    } finally {
      setBusyLookup(false);
    }
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void addDeliveries(query);
  }

  function toggleOne(deliveryNumber: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(deliveryNumber)) next.delete(deliveryNumber);
      else next.add(deliveryNumber);
      return next;
    });
  }

  function toggleAll() {
    if (deliveries.length > 0 && selectedOrdered.length === deliveries.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(deliveries.map((d) => d.deliveryNumber)));
    }
  }

  function toggleExpand(deliveryNumber: string) {
    if (deliveries.length === 1) {
      setSingleCollapsed((prev) => !prev);
      return;
    }
    setExpandedSet((prev) => {
      const next = new Set(prev);
      if (next.has(deliveryNumber)) next.delete(deliveryNumber);
      else next.add(deliveryNumber);
      return next;
    });
  }

  function removeDelivery(deliveryNumber: string) {
    setDeliveries((prev) => prev.filter((d) => d.deliveryNumber !== deliveryNumber));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(deliveryNumber);
      return next;
    });
    setExpandedSet((prev) => {
      if (!prev.has(deliveryNumber)) return prev;
      const next = new Set(prev);
      next.delete(deliveryNumber);
      return next;
    });
    inputRef.current?.focus();
  }

  function clearAll() {
    setDeliveries([]);
    setSelected(new Set());
    setExpandedSet(new Set());
    setSingleCollapsed(false);
    setLookupErrors([]);
    setPrintError(null);
    setPrintFallbackUrl(null);
    inputRef.current?.focus();
  }

  function handleClearRequest() {
    if (deliveries.length > 1) {
      setConfirmClearOpen(true);
    } else {
      clearAll();
    }
  }

  async function triggerAndNotifyPrint(res: PdfResponse) {
    const printRes = await triggerPdfPrint(res.blob);
    if (printRes.printed) {
      toast.success(
        `Enviado a impresión (${res.totalDocuments} docs · huella ${res.sha256.slice(0, 8)})`,
      );
      return;
    }
    setPrintFallbackUrl(printRes.fallbackUrl ?? null);
    toast.warning('El navegador bloqueó el diálogo automático de impresión.');
  }

  async function handleBatchAction(mode: 'print' | 'download') {
    const nums = selectedOrdered.map((d) => d.deliveryNumber);
    if (nums.length === 0) return;

    setBusyPrint(mode);
    setPrintError(null);
    setPrintFallbackUrl(null);
    try {
      const res = await api.printBatch(nums);
      onMarkPrinted(nums);
      if (mode === 'download') {
        downloadPdfBlob(res.blob, res.filename);
        toast.success(
          `PDF descargado (${res.totalDocuments} docs · huella ${res.sha256.slice(0, 8)})`,
        );
      } else {
        await triggerAndNotifyPrint(res);
      }
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Error al generar el PDF.');
      setPrintError(msg);
      toast.error(msg);
    } finally {
      setBusyPrint(null);
    }
  }

  async function handleSingleAction(
    deliveryNumber: string,
    templateId: DocumentTemplateId,
    mode: 'preview' | 'print',
  ) {
    const key = `${deliveryNumber}:${templateId}:${mode}`;
    setBusyPrint(key);
    setPrintError(null);
    setPrintFallbackUrl(null);
    try {
      const res = await api.printSingle(deliveryNumber, templateId);
      if (mode === 'preview') {
        openPdfInNewTab(res.blob);
      } else {
        onMarkPrinted([deliveryNumber]);
        await triggerAndNotifyPrint(res);
      }
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Error al generar el documento.');
      setPrintError(msg);
      toast.error(msg);
    } finally {
      setBusyPrint(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-h1 text-foreground">Imprimir entrega</h1>
        <p className="text-sm-pisa text-muted-foreground mt-1">
          Escanea o captura uno o varios números de entrega de SAP (PiSA Texcoco · IMSS / Bienestar).
        </p>
      </div>

      {healthStatus === 'offline' && (
        <Alert variant="destructive">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <AlertTitle>No hay conexión con el servidor</AlertTitle>
              <AlertDescription>
                Verifica la red de PiSA Texcoco o reintenta la conexión antes de consultar SAP.
              </AlertDescription>
            </div>
            <Button variant="outline" size="sm" onClick={onRetryHealth}>
              Reintentar
            </Button>
          </div>
        </Alert>
      )}

      {/* Buscador scanner-first */}
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <label htmlFor="delivery-search" className="sr-only">
              Número de entrega SAP
            </label>
            <ScanBarcode
              className="w-5 h-5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              ref={inputRef}
              id="delivery-search"
              type="text"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              sizeVariant="xl"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Escanea o escribe el número de entrega (puedes pegar varios)…"
              className="pl-11 pr-4 sm:pr-20 font-mono-code placeholder:font-sans"
            />
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex items-center px-2 py-0.5 rounded border border-border bg-secondary font-mono-code text-xs text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
            >
              Enter
            </kbd>
          </div>
          <Button
            type="submit"
            variant="secondary"
            size="xl"
            disabled={busyLookup || !query.trim()}
            aria-busy={busyLookup || undefined}
          >
            {busyLookup ? 'Buscando…' : 'Agregar entrega'}
          </Button>
        </form>

        {(recentDeliveries.length > 0 || isMockMode) && (
          <div className="mt-3.5 space-y-2">
            {recentDeliveries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">Últimas consultadas:</span>
                {recentDeliveries.map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={busyLookup}
                    onClick={() => void addDeliveries(num)}
                    className="min-h-9 px-3 rounded-lg bg-secondary hover:bg-accent border border-border font-mono-code text-xs text-foreground transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {num}
                  </button>
                ))}
              </div>
            )}

            {isMockMode && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">Entregas de prueba:</span>
                {DEMO_SAMPLES.map((s) => (
                  <button
                    key={s.num}
                    type="button"
                    disabled={busyLookup}
                    onClick={() => void addDeliveries(s.num)}
                    className="min-h-9 px-3 rounded-lg bg-secondary hover:bg-accent border border-border font-mono-code text-xs text-foreground transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {s.num} <span className="font-sans text-muted-foreground">({s.tag})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Errores de consulta y alertas de impresión */}
      {lookupErrors.length > 0 && (
        <div className="space-y-3">
          {lookupErrors.map((err, idx) =>
            err.code === '404' ? (
              <Alert
                key={`${err.deliveryNumber}-${idx}`}
                variant="destructive"
                onDismiss={() => setLookupErrors((prev) => prev.filter((_, i) => i !== idx))}
              >
                <AlertTitle>
                  No encontramos la entrega{' '}
                  <span className="font-mono-code">{err.deliveryNumber}</span>
                </AlertTitle>
                <AlertDescription>
                  <p className="font-semibold mt-1">Qué revisar</p>
                  <ul className="list-disc pl-5 mt-1 space-y-0.5">
                    <li>Compara el número con la remisión impresa (10 dígitos).</li>
                    <li>Si lo escribiste a mano, vuelve a escanear el código de barras.</li>
                    <li>Confirma con almacén que la entrega ya se liberó en SAP.</li>
                  </ul>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      inputRef.current?.focus();
                      inputRef.current?.select();
                    }}
                  >
                    Buscar de nuevo
                  </Button>
                </AlertDescription>
              </Alert>
            ) : (
              <Alert
                key={`${err.deliveryNumber}-${idx}`}
                variant="destructive"
                onDismiss={() => setLookupErrors((prev) => prev.filter((_, i) => i !== idx))}
              >
                <AlertTitle>
                  Entrega <span className="font-mono-code">{err.deliveryNumber}</span> no válida
                </AlertTitle>
                <AlertDescription>{err.message}</AlertDescription>
              </Alert>
            ),
          )}
        </div>
      )}

      {printError && (
        <Alert variant="destructive" onDismiss={() => setPrintError(null)}>
          <AlertTitle>No se pudo generar el PDF</AlertTitle>
          <AlertDescription>{printError}</AlertDescription>
        </Alert>
      )}

      {printFallbackUrl && (
        <Alert variant="warning" onDismiss={() => setPrintFallbackUrl(null)}>
          <AlertTitle>El navegador bloqueó el diálogo automático de impresión.</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>Abre el PDF en una pestaña nueva para enviarlo manualmente a la impresora.</span>
            <a
              href={printFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg border border-input-border bg-card text-foreground font-semibold text-xs hover:bg-background transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Abrir PDF manualmente
            </a>
          </AlertDescription>
        </Alert>
      )}

      {/* Estado de carga inicial, estado vacío o tabla de entregas */}
      {busyLookup && deliveries.length === 0 ? (
        <Card className="p-6 space-y-3" role="status" aria-label="Consultando entrega en SAP">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : deliveries.length === 0 ? (
        <Card className="p-8 sm:p-10 text-center">
          <FileText
            className="w-10 h-10 mx-auto text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="mt-3 text-h3 text-foreground">Sin entregas en la lista</h2>
          <p className="mt-1 text-sm-pisa text-muted-foreground max-w-md mx-auto">
            Agrega una entrega para revisar sus partidas y formatos individuales, o carga varias para
            imprimir el paquete completo en orden por entrega.
          </p>

          <div className="mt-6 pt-5 border-t border-border flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Atajos de teclado:</span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded border border-border bg-secondary font-mono-code text-foreground">
                F2
              </kbd>
              Enfocar escáner
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded border border-border bg-secondary font-mono-code text-foreground">
                Ctrl + P
              </kbd>
              Imprimir seleccionadas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded border border-border bg-secondary font-mono-code text-foreground">
                Esc
              </kbd>
              Limpiar entrada
            </span>
          </div>
        </Card>
      ) : (
        <>
          <TableWrapper labelledBy="deliveries-table-caption">
            <Table>
              <caption id="deliveries-table-caption" className="sr-only">
                Entregas cargadas para impresión
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-12">
                    <Checkbox
                      aria-label="Seleccionar todas las entregas"
                      checked={deliveries.length > 0 && selectedOrdered.length === deliveries.length}
                      indeterminate={
                        selectedOrdered.length > 0 && selectedOrdered.length < deliveries.length
                      }
                      onChange={toggleAll}
                    />
                  </TableHead>
                  <TableHead scope="col">Núm. Entrega</TableHead>
                  <TableHead scope="col">Destino / Unidad Médica</TableHead>
                  <TableHead scope="col">Partidas</TableHead>
                  <TableHead scope="col">Formatos</TableHead>
                  <TableHead scope="col" className="text-right">
                    Acciones
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliveries.map((d) => {
                  const isExpanded =
                    deliveries.length === 1
                      ? !singleCollapsed
                      : expandedSet.has(d.deliveryNumber);
                  const isPrinted = printedNumbers.has(d.deliveryNumber);

                  return (
                    <Fragment key={d.deliveryNumber}>
                      <TableRow className="hover:bg-background/50">
                        <TableCell data-label="Sel">
                          <Checkbox
                            aria-label={`Seleccionar entrega ${d.deliveryNumber}`}
                            checked={selected.has(d.deliveryNumber)}
                            onChange={() => toggleOne(d.deliveryNumber)}
                          />
                        </TableCell>
                        <TableHead
                          scope="row"
                          data-label="Núm. Entrega"
                          className="font-mono-code font-semibold text-foreground whitespace-nowrap"
                        >
                          <div>{d.deliveryNumber}</div>
                          <div className="text-xs font-normal text-muted-foreground">
                            Pedido {d.orderNumber}
                          </div>
                        </TableHead>
                        <TableCell data-label="Destino">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={d.clientType === 'BIENESTAR' ? 'bienestar' : 'imss'}>
                              {d.clientType === 'BIENESTAR' ? 'Bienestar' : 'IMSS'}
                            </Badge>
                            <span className="font-semibold text-foreground">
                              {d.destinationName}
                            </span>
                            <span className="font-mono-code text-xs text-muted-foreground">
                              Cliente SAP: {d.sapClientId}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground leading-snug">
                            {d.effectiveAddress}
                          </p>
                          {(d.hasAlternateAddress || isPrinted) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {d.hasAlternateAddress && (
                                <StatusBadge tone="warning" label="Domicilio alterno aplicado" />
                              )}
                              {isPrinted && <StatusBadge tone="success" label="Impreso" />}
                            </div>
                          )}
                        </TableCell>
                        <TableCell data-label="Partidas" className="font-mono-code whitespace-nowrap">
                          {d.items.length} {d.items.length === 1 ? 'partida' : 'partidas'}
                        </TableCell>
                        <TableCell data-label="Formatos">
                          <div className="flex flex-wrap gap-1.5">
                            {d.availableDocuments.map((doc) => (
                              <Badge key={doc.id} variant="secondary">
                                {doc.shortLabel}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell data-label="Acciones" className="text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-expanded={isExpanded}
                              aria-label={
                                isExpanded
                                  ? `Ocultar detalle de entrega ${d.deliveryNumber}`
                                  : `Ver detalle de entrega ${d.deliveryNumber}`
                              }
                              onClick={() => toggleExpand(d.deliveryNumber)}
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Quitar entrega ${d.deliveryNumber}`}
                              onClick={() => removeDelivery(d.deliveryNumber)}
                              className="hover:text-destructive-text hover:bg-destructive-subtle"
                            >
                              <X className="w-4 h-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>

                      {isExpanded && (
                        <TableRow key={`${d.deliveryNumber}-detail`} className="bg-background/50">
                          <TableCell colSpan={6} className="p-4 sm:p-5">
                            <div className="p-1 sm:p-2">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground mb-4">
                                <span>
                                  Contrato:{' '}
                                  <strong className="font-mono-code text-foreground font-semibold">
                                    {d.contractNumber}
                                  </strong>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Fecha entrega:{' '}
                                  <strong className="font-mono-code text-foreground font-semibold">
                                    {d.deliveryDate}
                                  </strong>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Sociedad:{' '}
                                  <strong className="text-foreground font-semibold">
                                    {d.societyName}
                                  </strong>
                                </span>
                              </div>

                              <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">
                                Partidas y caducidades
                              </h2>
                              <div
                                tabIndex={0}
                                role="region"
                                aria-label={`Partidas y caducidades de entrega ${d.deliveryNumber}`}
                                className="overflow-x-auto rounded-lg border border-border bg-card mb-4"
                              >
                                <table className="w-full text-left border-collapse">
                                  <caption className="sr-only">
                                    Partidas y caducidades de la entrega {d.deliveryNumber}
                                  </caption>
                                  <thead className="bg-card-header border-b border-border text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    <tr>
                                      <th scope="col" className="px-3 py-2 whitespace-nowrap">
                                        Clave
                                      </th>
                                      <th scope="col" className="px-3 py-2">
                                        Descripción
                                      </th>
                                      <th scope="col" className="px-3 py-2 whitespace-nowrap">
                                        Lote
                                      </th>
                                      <th scope="col" className="px-3 py-2 whitespace-nowrap">
                                        Caducidad
                                      </th>
                                      <th
                                        scope="col"
                                        className="px-3 py-2 text-right whitespace-nowrap"
                                      >
                                        Cantidad
                                      </th>
                                      <th scope="col" className="px-3 py-2 whitespace-nowrap">
                                        U.M.
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border text-sm-pisa">
                                    {d.items.map((item, itemIdx) => (
                                      <tr
                                        key={`${item.lineNumber}-${item.materialCode}-${item.batch}-${itemIdx}`}
                                      >
                                        <td className="px-3 py-2 font-mono-code font-semibold text-foreground whitespace-nowrap">
                                          {item.materialCode}
                                        </td>
                                        <td className="px-3 py-2 text-foreground min-w-52">
                                          {item.description}
                                        </td>
                                        <td className="px-3 py-2 font-mono-code text-foreground whitespace-nowrap">
                                          {item.batch}
                                        </td>
                                        <td className="px-3 py-2 font-mono-code text-muted-foreground whitespace-nowrap">
                                          {item.expiryDate}
                                        </td>
                                        <td className="px-3 py-2 font-mono-code text-right font-semibold text-foreground whitespace-nowrap">
                                          {item.quantity.toLocaleString('es-MX')}
                                        </td>
                                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                                          {item.unit}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>

                              <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground mb-3">
                                Formatos individuales disponibles
                              </h2>
                              <div className="grid sm:grid-cols-2 gap-3">
                                {d.availableDocuments.map((doc) => {
                                  const previewKey = `${d.deliveryNumber}:${doc.id}:preview`;
                                  const printKey = `${d.deliveryNumber}:${doc.id}:print`;

                                  return (
                                    <Card
                                      key={doc.id}
                                      className="p-4 flex flex-col justify-between gap-3"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <StatusBadge tone="success" label="Listo" />
                                          <Badge variant="secondary" className="font-mono-code">
                                            {doc.version}
                                          </Badge>
                                        </div>
                                        <h3 className="text-h3 text-foreground mt-2">{doc.name}</h3>
                                        <p className="text-sm-pisa text-muted-foreground mt-1">
                                          {doc.description}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-2.5 pt-2 border-t border-border">
                                        <Button
                                          variant="outline"
                                          size="lg"
                                          className="flex-1"
                                          disabled={busyPrint !== null}
                                          onClick={() =>
                                            void handleSingleAction(
                                              d.deliveryNumber,
                                              doc.id,
                                              'preview',
                                            )
                                          }
                                        >
                                          <Eye className="w-4 h-4" aria-hidden="true" />
                                          {busyPrint === previewKey ? 'Abriendo…' : 'Ver'}
                                        </Button>
                                        <Button
                                          variant="secondary"
                                          size="lg"
                                          className="flex-1"
                                          disabled={busyPrint !== null}
                                          onClick={() =>
                                            void handleSingleAction(
                                              d.deliveryNumber,
                                              doc.id,
                                              'print',
                                            )
                                          }
                                        >
                                          <Printer className="w-4 h-4" aria-hidden="true" />
                                          {busyPrint === printKey ? 'Generando…' : 'Imprimir'}
                                        </Button>
                                      </div>
                                    </Card>
                                  );
                                })}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </TableWrapper>

          {deliveries.length > 1 && (
            <p className="text-xs text-muted-foreground">
              Orden de impresión consolidado: se imprimen todos los documentos de cada entrega antes
              de pasar a la siguiente entrega.
            </p>
          )}

          {/* Barra de acciones sticky */}
          <div className="sticky bottom-3 z-10 bg-card/95 backdrop-blur-xs border border-border rounded-xl p-4 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                {selectedOrdered.length}{' '}
                {selectedOrdered.length === 1 ? 'entrega' : 'entregas'} · {totalDocumentsCount}{' '}
                {totalDocumentsCount === 1 ? 'documento' : 'documentos'} ·{' '}
                <span className="text-muted-foreground font-normal">
                  Firma:{' '}
                  <strong className="text-foreground">
                    {activeShift?.representativeName ?? 'Turno no configurado'}
                  </strong>
                </span>
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Se registra en bitácora con tu usuario y la huella SHA-256 del PDF.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="ghost"
                size="lg"
                disabled={busyPrint !== null}
                onClick={handleClearRequest}
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Limpiar
              </Button>
              <Button
                variant="outline"
                size="lg"
                disabled={selectedOrdered.length === 0 || busyPrint !== null}
                onClick={() => void handleBatchAction('download')}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                {busyPrint === 'download' ? 'Descargando…' : 'Descargar PDF'}
              </Button>
              <Button
                variant="default"
                size="lg"
                disabled={selectedOrdered.length === 0 || busyPrint !== null}
                onClick={() => void handleBatchAction('print')}
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                {busyPrint === 'print'
                  ? 'Generando…'
                  : `Imprimir (${selectedOrdered.length})`}
              </Button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          clearAll();
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
        title="¿Quitar todas las entregas de la lista?"
        description={`Se quitarán ${deliveries.length} entregas cargadas de la lista de impresión actual.`}
        confirmLabel="Sí, limpiar lista"
        cancelLabel="Cancelar"
        confirmVariant="destructive"
      />
    </div>
  );
}
