import type React from 'react';
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Pencil,
  Printer,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ClientType,
  DocumentTemplateId,
  NormalizedDelivery,
  ShiftRepresentative,
} from '@pisa/shared';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { ConfirmDialog, Dialog } from '../components/ui/dialog';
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

interface PdfPreviewState {
  title: string;
  deliveryNumber: string;
  res: PdfResponse;
}

const DEMO_SAMPLES = [
  { num: '293286004', client: 'IMSS' as const, label: 'ZCV1 · ZCC1 · ZCV6 (3 hojas)' },
  { num: '293284063', client: 'BIENESTAR' as const, label: 'ZCV7 · Vicios ODL · Canje OPL (3 hojas)' },
  { num: '0080412377', client: 'IMSS' as const, label: 'HGR 196 Ecatepec · Dir. alterna' },
  { num: '0080412380', client: 'IMSS' as const, label: 'Almacén EdoMex Oriente' },
  { num: '0080412401', client: 'BIENESTAR' as const, label: 'Almacén Estatal · Dir. alterna' },
  { num: '0080412405', client: 'BIENESTAR' as const, label: 'Hospital Texcoco Bicentenario' },
] as const;

function normalizeDeliveryToken(value: string): string {
  const trimmed = value.trim();
  return /^\d{1,10}$/.test(trimmed) ? trimmed.padStart(10, '0') : trimmed;
}

function parseQueryTokens(rawInput: string): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const token of rawInput.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean)) {
    const normalized = normalizeDeliveryToken(token);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    unique.push(token);
  }
  return unique;
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function isMissingRemission(d: NormalizedDelivery): boolean {
  return d.clientType === 'BIENESTAR' && !d.remissionNumber?.trim();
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
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [remissionDrafts, setRemissionDrafts] = useState<Record<string, string>>({});
  const [remissionDialogOpen, setRemissionDialogOpen] = useState(false);
  const [remissionFocusTarget, setRemissionFocusTarget] = useState<string | null>(null);
  const [savingRemissions, setSavingRemissions] = useState(false);
  const [remissionDialogError, setRemissionDialogError] = useState<string | null>(null);
  const [newRemDelivery, setNewRemDelivery] = useState('');
  const [newRemValue, setNewRemValue] = useState('');
  const [addingRemRow, setAddingRemRow] = useState(false);
  const [pendingDeleteRemission, setPendingDeleteRemission] = useState<string | null>(null);
  const [deletingRemission, setDeletingRemission] = useState(false);
  const [deleteRemissionError, setDeleteRemissionError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdfPreview) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(new Blob([pdfPreview.res.blob], { type: 'application/pdf' }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pdfPreview]);

  const inputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const remissionInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;

  useEffect(() => {
    if (!remissionDialogOpen || !remissionFocusTarget) return;
    const frame = requestAnimationFrame(() => {
      const target = remissionInputRefs.current[remissionFocusTarget];
      target?.focus();
      target?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [remissionDialogOpen, remissionFocusTarget]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideMouseDown(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [menuOpen]);

  const selectedOrdered = deliveries.filter((d) => selected.has(d.deliveryNumber));
  const bienestarDeliveries = deliveries.filter((d) => d.clientType === 'BIENESTAR');
  const missingRemissionCount = bienestarDeliveries.filter(isMissingRemission).length;
  const missingRemissionSelected = selectedOrdered.filter(isMissingRemission);
  const totalDocumentsCount = selectedOrdered.reduce(
    (sum, d) => sum + d.availableDocuments.length,
    0,
  );
  const pendingTokens = parseQueryTokens(query);
  const singleDeliveryNumber = deliveries.length === 1 ? deliveries[0].deliveryNumber : null;

  const demoNumSet = new Set<string>(isMockMode ? DEMO_SAMPLES.map((s) => s.num) : []);
  const uniqueRecents = recentDeliveries.filter((num) => !demoNumSet.has(num));
  const hasQuickItems = uniqueRecents.length > 0 || isMockMode;
  const normalizedFilter = pendingTokens.length <= 1 ? query.trim().toLowerCase() : '';
  const filteredRecents = normalizedFilter
    ? uniqueRecents.filter((num) => num.toLowerCase().includes(normalizedFilter))
    : uniqueRecents;
  const filteredSamples = normalizedFilter
    ? DEMO_SAMPLES.filter(
        (s) =>
          s.num.toLowerCase().includes(normalizedFilter) ||
          s.label.toLowerCase().includes(normalizedFilter) ||
          s.client.toLowerCase().includes(normalizedFilter),
      )
    : DEMO_SAMPLES;

  function findLoadedDelivery(token: string): NormalizedDelivery | undefined {
    const normalized = normalizeDeliveryToken(token);
    return deliveries.find(
      (d) =>
        d.deliveryNumber === token || normalizeDeliveryToken(d.deliveryNumber) === normalized,
    );
  }

  function handleQuickChipClick(token: string) {
    const existing = findLoadedDelivery(token);
    if (existing) {
      toggleOne(existing.deliveryNumber);
      return;
    }
    void addDeliveries(token);
  }

  function removePendingToken(tokenToRemove: string) {
    const remaining = pendingTokens.filter((t) => t !== tokenToRemove);
    setQuery(remaining.join(' '));
    inputRef.current?.focus();
  }

  function renderMenuOption(num: string, label?: string, client?: ClientType) {
    const loaded = findLoadedDelivery(num);
    const isSelected = Boolean(loaded && selected.has(loaded.deliveryNumber));
    const resolvedClient = loaded?.clientType ?? client;

    return (
      <button
        key={num}
        type="button"
        role="option"
        aria-selected={isSelected}
        disabled={busyLookup}
        onClick={() => handleQuickChipClick(num)}
        className={`w-full min-h-11 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isSelected ? 'bg-accent/70 hover:bg-accent' : 'hover:bg-secondary/70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className={`w-4 h-4 rounded-xs border flex items-center justify-center shrink-0 transition-colors ${
              isSelected
                ? 'bg-primary border-primary text-sidebar-foreground'
                : 'border-input-border bg-card'
            }`}
          >
            {isSelected && <Check className="w-3 h-3" />}
          </span>
          <span className="font-mono-code font-semibold text-sm text-foreground shrink-0">
            {num}
          </span>
          {label && <span className="text-xs text-muted-foreground truncate">{label}</span>}
        </div>
        {resolvedClient && (
          <Badge variant={resolvedClient === 'BIENESTAR' ? 'bienestar' : 'imss'}>
            {resolvedClient === 'BIENESTAR' ? 'Bienestar' : 'IMSS'}
          </Badge>
        )}
      </button>
    );
  }

  useEffect(() => {
    setSingleCollapsed(false);
  }, [singleDeliveryNumber]);

  const shortcutRef = useRef({
    hasDeliveries: false,
    canPrint: false,
    triggerPrint: () => {},
    handleBlockedPrint: () => {},
  });
  shortcutRef.current = {
    hasDeliveries: deliveries.length > 0,
    canPrint:
      selectedOrdered.length > 0 && missingRemissionSelected.length === 0 && busyPrint === null,
    triggerPrint: () => {
      void handleBatchAction('print');
    },
    handleBlockedPrint: () => {
      if (busyPrint !== null) return;
      if (missingRemissionSelected.length > 0) {
        toast.warning(
          `Captura la orden de remisión de ${missingRemissionSelected[0].deliveryNumber} antes de imprimir.`,
        );
        openRemissionDialog(missingRemissionSelected[0].deliveryNumber);
        return;
      }
      if (selectedOrdered.length === 0) {
        toast.warning('Selecciona al menos una entrega para imprimir.');
      }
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
        if (shortcutRef.current.hasDeliveries) {
          e.preventDefault();
          if (shortcutRef.current.canPrint) {
            shortcutRef.current.triggerPrint();
          } else {
            shortcutRef.current.handleBlockedPrint();
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        if (menuOpenRef.current) {
          setMenuOpen(false);
          inputRef.current?.focus();
          return;
        }
        if (document.activeElement === inputRef.current) {
          setQuery('');
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  async function addDeliveries(rawInput: string) {
    if (busyLookup) return;

    const uniqueTokens = parseQueryTokens(rawInput);
    if (uniqueTokens.length === 0) return;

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
    setMenuOpen(false);
    void addDeliveries(query);
  }

  function openRemissionDialog(focusDeliveryNumber?: string) {
    setRemissionDrafts((prev) => {
      const next = { ...prev };
      for (const d of bienestarDeliveries) {
        if (next[d.deliveryNumber] === undefined) {
          next[d.deliveryNumber] = d.remissionNumber ?? '';
        }
      }
      return next;
    });
    const target =
      focusDeliveryNumber ??
      bienestarDeliveries.find(isMissingRemission)?.deliveryNumber ??
      bienestarDeliveries[0]?.deliveryNumber ??
      null;
    setRemissionDialogError(null);
    setNewRemDelivery('');
    setNewRemValue('');
    setRemissionFocusTarget(target);
    setRemissionDialogOpen(true);
  }

  async function handleAddRemissionRow(e: FormEvent) {
    e.preventDefault();
    const rawNum = newRemDelivery.trim();
    const rawRem = newRemValue.trim();
    if (!rawNum) return;

    setAddingRemRow(true);
    setRemissionDialogError(null);
    try {
      let target = findLoadedDelivery(rawNum);
      if (!target) {
        const res = await api.lookupDeliveries([rawNum]);
        if (res.errors.length > 0 || res.found.length === 0) {
          setRemissionDialogError(
            res.errors[0]?.message ?? `No encontramos la entrega ${rawNum} en SAP.`,
          );
          return;
        }
        target = res.found[0];
        if (target.clientType !== 'BIENESTAR') {
          setRemissionDialogError(
            `La entrega ${target.deliveryNumber} es IMSS y no utiliza orden de remisión.`,
          );
          return;
        }
        const loaded = target;
        setDeliveries((prev) => {
          const map = new Map(prev.map((d) => [d.deliveryNumber, d]));
          map.set(loaded.deliveryNumber, loaded);
          return Array.from(map.values());
        });
        setSelected((prev) => {
          const next = new Set(prev);
          next.add(loaded.deliveryNumber);
          return next;
        });
        onAddRecent([loaded.deliveryNumber]);
      } else if (target.clientType !== 'BIENESTAR') {
        setRemissionDialogError(
          `La entrega ${target.deliveryNumber} es IMSS y no utiliza orden de remisión.`,
        );
        return;
      }

      if (rawRem) {
        const saved = await api.saveDeliveryRemission(target.deliveryNumber, rawRem);
        setDeliveries((prev) =>
          prev.map((d) => (d.deliveryNumber === saved.deliveryNumber ? saved : d)),
        );
        setRemissionDrafts((prev) => ({
          ...prev,
          [saved.deliveryNumber]: saved.remissionNumber ?? '',
        }));
        toast.success(`Orden de remisión guardada (${saved.deliveryNumber})`);
      } else {
        setRemissionDrafts((prev) => ({
          ...prev,
          [target.deliveryNumber]: prev[target.deliveryNumber] ?? target.remissionNumber ?? '',
        }));
        setRemissionFocusTarget(target.deliveryNumber);
      }

      setNewRemDelivery('');
      setNewRemValue('');
    } catch (err: unknown) {
      setRemissionDialogError(getErrorMessage(err, 'No se pudo agregar la entrega.'));
    } finally {
      setAddingRemRow(false);
    }
  }

  async function handleConfirmDeleteRemission() {
    if (!pendingDeleteRemission) return;
    const deliveryNumber = pendingDeleteRemission;
    setDeletingRemission(true);
    setDeleteRemissionError(null);
    try {
      const updated = await api.deleteDeliveryRemission(deliveryNumber);
      setDeliveries((prev) =>
        prev.map((d) => (d.deliveryNumber === deliveryNumber ? updated : d)),
      );
      setRemissionDrafts((prev) => ({ ...prev, [deliveryNumber]: '' }));
      setPendingDeleteRemission(null);
      toast.success(`Orden de remisión eliminada (${deliveryNumber})`);
    } catch (err: unknown) {
      setDeleteRemissionError(
        getErrorMessage(err, 'No se pudo borrar la orden de remisión.'),
      );
    } finally {
      setDeletingRemission(false);
    }
  }

  async function handleSaveAllRemissions() {
    const dirtyEntries = bienestarDeliveries
      .map((d) => ({
        deliveryNumber: d.deliveryNumber,
        value: (remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '').trim(),
        current: d.remissionNumber ?? '',
      }))
      .filter((entry) => entry.value.length > 0 && entry.value !== entry.current);

    if (dirtyEntries.length === 0) {
      if (missingRemissionCount === 0) {
        setRemissionDialogOpen(false);
      } else {
        setRemissionDialogError('Captura al menos una orden de remisión.');
      }
      return;
    }

    setSavingRemissions(true);
    setRemissionDialogError(null);

    // shortcut: guarda fila por fila via PUT individual; agrupar en endpoint batch si los lotes Bienestar superan ~30 entregas.
    const results = await Promise.allSettled(
      dirtyEntries.map(({ deliveryNumber, value }) =>
        api.saveDeliveryRemission(deliveryNumber, value),
      ),
    );

    const updatedMap = new Map<string, NormalizedDelivery>();
    let firstError: string | null = null;
    for (const res of results) {
      if (res.status === 'fulfilled') {
        updatedMap.set(res.value.deliveryNumber, res.value);
      } else if (!firstError) {
        firstError = getErrorMessage(res.reason, 'No se pudo guardar una o más remisiones.');
      }
    }

    if (updatedMap.size > 0) {
      setDeliveries((prev) =>
        prev.map((d) => updatedMap.get(d.deliveryNumber) ?? d),
      );
      setRemissionDrafts((prev) => {
        const next = { ...prev };
        for (const [num, updated] of updatedMap) {
          next[num] = updated.remissionNumber ?? '';
        }
        return next;
      });
    }

    setSavingRemissions(false);
    if (firstError) {
      setRemissionDialogError(firstError);
      return;
    }

    toast.success(
      updatedMap.size === 1
        ? 'Orden de remisión guardada'
        : `${updatedMap.size} órdenes de remisión guardadas`,
    );
    setRemissionDialogOpen(false);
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
    setRemissionDrafts({});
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
    docName: string,
    mode: 'preview' | 'print',
  ) {
    const key = `${deliveryNumber}:${templateId}:${mode}`;
    setBusyPrint(key);
    setPrintError(null);
    setPrintFallbackUrl(null);
    try {
      const res = await api.printSingle(deliveryNumber, templateId);
      if (mode === 'preview') {
        setPdfPreview({ title: docName, deliveryNumber, res });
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

      {/* Buscador scanner-first con Command Combobox y riel de selección */}
      <Card className="p-0">
        <div ref={searchBoxRef} className="relative p-3.5 sm:p-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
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
                role="combobox"
                aria-expanded={hasQuickItems ? menuOpen : undefined}
                aria-controls={hasQuickItems ? 'delivery-quick-menu' : undefined}
                aria-autocomplete="list"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                sizeVariant="xl"
                value={query}
                onClick={() => {
                  if (hasQuickItems) setMenuOpen(true);
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (hasQuickItems && !menuOpen) setMenuOpen(true);
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (!/[\r\n\t]/.test(pasted)) return;
                  e.preventDefault();
                  const tokens = pasted
                    .split(/[\s,;]+/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (tokens.length === 0) return;
                  const joined = tokens.join(' ');
                  setQuery((prev) => (prev.trim() ? `${prev.trim()} ${joined}` : joined));
                }}
                placeholder="Escanea, busca o pega varias entregas (Excel, coma o espacio)…"
                className={`pl-11 font-mono-code placeholder:font-sans ${
                  hasQuickItems ? 'pr-32 sm:pr-36' : 'pr-11'
                }`}
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {query.length > 0 && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                {hasQuickItems && (
                  <button
                    type="button"
                    aria-expanded={menuOpen}
                    aria-controls="delivery-quick-menu"
                    onClick={() => setMenuOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-border bg-secondary hover:bg-accent text-xs font-medium text-foreground transition-colors cursor-pointer"
                  >
                    <span>{isMockMode ? 'Catálogo' : 'Recientes'}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${
                        menuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="xl"
              disabled={busyLookup || !query.trim()}
              aria-busy={busyLookup || undefined}
            >
              {busyLookup
                ? 'Buscando…'
                : pendingTokens.length > 1
                  ? `Agregar (${pendingTokens.length})`
                  : 'Agregar'}
            </Button>
          </form>

          {pendingTokens.length > 1 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">
                Se agregarán {pendingTokens.length} entregas:
              </span>
              {pendingTokens.map((token) => (
                <Badge key={token} variant="outline" className="font-mono-code pr-1 gap-1">
                  <span>{token}</span>
                  <button
                    type="button"
                    aria-label={`Quitar ${token} de la búsqueda`}
                    onClick={() => removePendingToken(token)}
                    className="inline-flex items-center justify-center w-5 h-5 rounded-full text-muted-foreground hover:text-destructive-text hover:bg-destructive-subtle transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </Badge>
              ))}
              <span className="text-muted-foreground">Enter para consultar</span>
            </div>
          )}

          {menuOpen && hasQuickItems && (
            <div
              id="delivery-quick-menu"
              role="listbox"
              aria-multiselectable="true"
              aria-label="Selección rápida de entregas"
              className="absolute left-3.5 right-3.5 sm:left-4 sm:right-4 top-full -mt-1 z-30 rounded-xl border border-border bg-card shadow-lg overflow-hidden"
            >
              <div className="max-h-72 overflow-y-auto p-1.5 space-y-2">
                {filteredRecents.length > 0 && (
                  <div className="space-y-0.5">
                    <p className="px-2.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      Recientes
                    </p>
                    {filteredRecents.map((num) => renderMenuOption(num))}
                  </div>
                )}

                {isMockMode && filteredSamples.length > 0 && (
                  <div className="space-y-0.5">
                    <p className="px-2.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Entregas de prueba
                    </p>
                    {filteredSamples.map((s) => renderMenuOption(s.num, s.label, s.client))}
                  </div>
                )}

                {filteredRecents.length === 0 && (!isMockMode || filteredSamples.length === 0) && (
                  <p className="px-3 py-3 text-xs text-muted-foreground">
                    Presiona <span className="font-mono-code font-semibold text-foreground">Enter</span>{' '}
                    para consultar <span className="font-mono-code font-semibold text-foreground">{query.trim()}</span>{' '}
                    en SAP.
                  </p>
                )}
              </div>

              <div className="px-3 py-2 border-t border-border bg-card-header flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Clic para agregar o quitar varias entregas · Esc para cerrar</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setMenuOpen(false)}
                >
                  Listo
                </Button>
              </div>
            </div>
          )}
        </div>

        {deliveries.length > 0 && (
          <div className="px-3.5 sm:px-4 py-2.5 border-t border-border bg-card-header rounded-b-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">
                  En cola ({deliveries.length})
                </span>
                <span className="font-mono-code text-muted-foreground">
                  {selectedOrdered.length} {selectedOrdered.length === 1 ? 'seleccionada' : 'seleccionadas'}
                </span>
                {missingRemissionCount > 0 && (
                  <span className="text-warning-text font-medium">
                    · {missingRemissionCount} sin remisión
                  </span>
                )}
              </div>
              <span className="text-muted-foreground hidden sm:inline">
                Clic para seleccionar · × para quitar
              </span>
            </div>

            <div
              role="group"
              aria-label="Órdenes cargadas en cola"
              className="mt-2 max-h-24 overflow-y-auto flex flex-wrap gap-1.5"
            >
              {deliveries.map((d) => {
                const isSelected = selected.has(d.deliveryNumber);
                const needsRemission = isMissingRemission(d);
                const dotColor = needsRemission
                  ? 'bg-warning'
                  : d.clientType === 'BIENESTAR'
                    ? isSelected
                      ? 'bg-success'
                      : 'bg-success/40'
                    : isSelected
                      ? 'bg-primary'
                      : 'bg-primary/40';

                return (
                  <div
                    key={d.deliveryNumber}
                    className={`inline-flex items-center rounded-md border transition-colors ${
                      isSelected
                        ? 'bg-card border-primary/50 text-foreground shadow-2xs'
                        : 'bg-transparent border-dashed border-input-border/70 text-muted-foreground'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      title={`${d.destinationName}${needsRemission ? ' · Falta remisión' : ''}`}
                      onClick={() => toggleOne(d.deliveryNumber)}
                      className="inline-flex items-center gap-1.5 h-7 pl-2 pr-1.5 text-xs cursor-pointer"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`}
                        aria-hidden="true"
                      />
                      <span className="font-mono-code font-semibold">{d.deliveryNumber}</span>
                      {isSelected && (
                        <Check className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar entrega ${d.deliveryNumber}`}
                      onClick={() => removeDelivery(d.deliveryNumber)}
                      className="inline-flex items-center justify-center h-7 w-6 rounded-r-md border-l border-border/80 text-muted-foreground hover:bg-destructive-subtle hover:text-destructive-text transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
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
                          {(d.hasAlternateAddress ||
                            isPrinted ||
                            d.clientType === 'BIENESTAR') && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {d.hasAlternateAddress && (
                                <StatusBadge tone="warning" label="Domicilio alterno aplicado" />
                              )}
                              {d.clientType === 'BIENESTAR' &&
                                (isMissingRemission(d) ? (
                                  <button
                                    type="button"
                                    onClick={() => openRemissionDialog(d.deliveryNumber)}
                                    className="inline-flex items-center gap-1.5 rounded-full focus-visible:outline-2 cursor-pointer hover:opacity-85 transition-opacity"
                                  >
                                    <StatusBadge tone="warning" label="Falta remisión · Capturar" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openRemissionDialog(d.deliveryNumber)}
                                    title="Editar orden de remisión"
                                    className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-subtle text-success-text px-2.5 py-0.5 text-xs font-semibold hover:opacity-85 transition-opacity cursor-pointer"
                                  >
                                    <span>Remisión:</span>
                                    <span className="font-mono-code">{d.remissionNumber}</span>
                                    <Pencil className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                ))}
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
                                  const missingRemission = isMissingRemission(d);

                                  return (
                                    <Card
                                      key={doc.id}
                                      className="p-4 flex flex-col justify-between gap-3"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <StatusBadge
                                            tone={missingRemission ? 'warning' : 'success'}
                                            label={missingRemission ? 'Falta remisión' : 'Listo'}
                                          />
                                          <Badge variant="secondary" className="font-mono-code">
                                            {doc.version}
                                          </Badge>
                                        </div>
                                        <h3 className="text-h3 text-foreground mt-2">{doc.name}</h3>
                                        <p className="text-sm-pisa text-muted-foreground mt-1">
                                          {doc.description}
                                        </p>
                                        {missingRemission && (
                                          <div className="mt-2 flex flex-wrap items-center gap-2">
                                            <p className="text-xs text-warning-text font-medium">
                                              Captura la orden de remisión para ver o imprimir este
                                              formato.
                                            </p>
                                            <Button
                                              variant="outline"
                                              size="sm"
                                              onClick={() => openRemissionDialog(d.deliveryNumber)}
                                            >
                                              Capturar remisión
                                            </Button>
                                          </div>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2.5 pt-2 border-t border-border">
                                        <Button
                                          variant="outline"
                                          size="lg"
                                          className="flex-1"
                                          disabled={missingRemission || busyPrint !== null}
                                          onClick={() =>
                                            void handleSingleAction(
                                              d.deliveryNumber,
                                              doc.id,
                                              doc.name,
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
                                          disabled={missingRemission || busyPrint !== null}
                                          onClick={() =>
                                            void handleSingleAction(
                                              d.deliveryNumber,
                                              doc.id,
                                              doc.name,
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
              {missingRemissionSelected.length > 0 ? (
                <p className="text-xs text-warning-text font-medium mt-0.5">
                  Falta orden de remisión en:{' '}
                  {missingRemissionSelected.map((d) => d.deliveryNumber).join(', ')}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Se registra en bitácora con tu usuario y la huella SHA-256 del PDF.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {bienestarDeliveries.length > 0 && (
                <Button
                  variant={missingRemissionSelected.length > 0 ? 'secondary' : 'outline'}
                  size="lg"
                  onClick={() =>
                    openRemissionDialog(missingRemissionSelected[0]?.deliveryNumber)
                  }
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  {missingRemissionSelected.length > 0
                    ? `Capturar remisiones (${missingRemissionSelected.length})`
                    : `Remisiones (${bienestarDeliveries.length})`}
                </Button>
              )}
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
                disabled={
                  selectedOrdered.length === 0 ||
                  missingRemissionSelected.length > 0 ||
                  busyPrint !== null
                }
                onClick={() => void handleBatchAction('download')}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                {busyPrint === 'download' ? 'Descargando…' : 'Descargar PDF'}
              </Button>
              <Button
                variant="default"
                size="lg"
                disabled={
                  selectedOrdered.length === 0 ||
                  missingRemissionSelected.length > 0 ||
                  busyPrint !== null
                }
                onClick={() => void handleBatchAction('print')}
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                {busyPrint === 'print'
                  ? 'Generando…'
                  : `Imprimir (${selectedOrdered.length})`}
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground text-center">
            Atajos: <kbd className="px-1 py-0.5 rounded border border-border bg-secondary font-mono-code text-foreground">F2</kbd> enfocar escáner ·{' '}
            <kbd className="px-1 py-0.5 rounded border border-border bg-secondary font-mono-code text-foreground">Ctrl+P</kbd> imprimir ·{' '}
            <kbd className="px-1 py-0.5 rounded border border-border bg-secondary font-mono-code text-foreground">Esc</kbd> limpiar entrada
          </p>
        </>
      )}

      <Dialog
        open={pdfPreview !== null}
        onClose={() => setPdfPreview(null)}
        title={pdfPreview?.title ?? 'Vista previa del documento'}
        description={
          pdfPreview
            ? `Entrega ${pdfPreview.deliveryNumber} · huella ${pdfPreview.res.sha256.slice(0, 8)}`
            : undefined
        }
        maxWidthClass="max-w-[min(960px,calc(100vw-2rem))]"
      >
        {pdfPreview && (
          <div>
            {previewUrl && (
              <iframe
                src={previewUrl}
                title={`Vista previa: ${pdfPreview.title}`}
                className="w-full h-[70dvh] rounded-lg border border-border bg-secondary"
              />
            )}
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
              <Button
                variant="outline"
                size="lg"
                onClick={() => downloadPdfBlob(pdfPreview.res.blob, pdfPreview.res.filename)}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Descargar PDF
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => {
                  onMarkPrinted([pdfPreview.deliveryNumber]);
                  void triggerAndNotifyPrint(pdfPreview.res);
                }}
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                Imprimir
              </Button>
              <Button variant="outline" size="lg" onClick={() => setPdfPreview(null)}>
                Cerrar
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={remissionDialogOpen}
        onClose={() => {
          if (!savingRemissions) setRemissionDialogOpen(false);
        }}
        title="Órdenes de remisión (Bienestar)"
        description={`${bienestarDeliveries.length} ${bienestarDeliveries.length === 1 ? 'entrega' : 'entregas'} en cola · Pulsa Enter o Tab para pasar a la siguiente fila.`}
        error={remissionDialogError}
        maxWidthClass="max-w-[min(860px,calc(100vw-2rem))]"
      >
        {(() => {
          const dialogPendingCount = bienestarDeliveries.filter(
            (d) => !(remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '').trim(),
          ).length;
          const dialogDirtyCount = bienestarDeliveries.filter((d) => {
            const val = (remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '').trim();
            return val.length > 0 && val !== (d.remissionNumber ?? '');
          }).length;

          return (
            <div>
              <form
                onSubmit={(e) => void handleAddRemissionRow(e)}
                className="mb-3 flex flex-col sm:flex-row gap-2"
              >
                <label htmlFor="new-rem-delivery" className="sr-only">
                  Número de entrega Bienestar
                </label>
                <Input
                  id="new-rem-delivery"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={newRemDelivery}
                  disabled={addingRemRow || savingRemissions}
                  onChange={(e) => setNewRemDelivery(e.target.value)}
                  placeholder="Núm. entrega Bienestar…"
                  className="h-9 sm:w-48 font-mono-code text-xs placeholder:font-sans"
                />
                <label htmlFor="new-rem-value" className="sr-only">
                  Orden de remisión
                </label>
                <Input
                  id="new-rem-value"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={newRemValue}
                  disabled={addingRemRow || savingRemissions}
                  onChange={(e) => setNewRemValue(e.target.value)}
                  placeholder="Orden de remisión (opcional)…"
                  className="h-9 flex-1 font-mono-code text-xs placeholder:font-sans"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={addingRemRow || savingRemissions || !newRemDelivery.trim()}
                  aria-busy={addingRemRow || undefined}
                >
                  {addingRemRow ? 'Agregando…' : 'Agregar'}
                </Button>
              </form>

              <div className="max-h-[55dvh] overflow-auto rounded-lg border border-border bg-card">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="sticky top-0 z-10 bg-card-header border-b border-border text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                        Núm. Entrega
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Destino / Unidad (SAP)
                      </th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                        Orden de remisión
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {bienestarDeliveries.map((d, idx) => {
                      const draft = remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '';
                      const isEmpty = !draft.trim();
                      const nextDelivery = bienestarDeliveries[idx + 1]?.deliveryNumber;

                      return (
                        <tr key={d.deliveryNumber}>
                          <td className="px-3 py-2.5 font-mono-code font-semibold text-foreground whitespace-nowrap align-top">
                            {d.deliveryNumber}
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <div className="font-medium text-foreground leading-snug">
                              {d.destinationName}
                            </div>
                            <div className="text-xs font-mono-code text-muted-foreground mt-0.5">
                              {d.supplyOrder || d.contractNumber}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <label
                              htmlFor={`batch-remission-${d.deliveryNumber}`}
                              className="sr-only"
                            >
                              Orden de remisión de entrega {d.deliveryNumber}
                            </label>
                            <Input
                              ref={(el) => {
                                remissionInputRefs.current[d.deliveryNumber] = el;
                              }}
                              id={`batch-remission-${d.deliveryNumber}`}
                              type="text"
                              autoComplete="off"
                              spellCheck={false}
                              value={draft}
                              error={isEmpty}
                              disabled={savingRemissions}
                              placeholder="Captura remisión…"
                              className="h-9 w-44 sm:w-48 font-mono-code text-xs placeholder:font-sans"
                              onChange={(e) =>
                                setRemissionDrafts((prev) => ({
                                  ...prev,
                                  [d.deliveryNumber]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter') return;
                                e.preventDefault();
                                if (nextDelivery) {
                                  const nextEl = remissionInputRefs.current[nextDelivery];
                                  nextEl?.focus();
                                  nextEl?.select();
                                } else {
                                  void handleSaveAllRemissions();
                                }
                              }}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap align-top">
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={!d.remissionNumber || savingRemissions}
                              aria-label={`Borrar orden de remisión de ${d.deliveryNumber}`}
                              title="Borrar orden de remisión"
                              onClick={() => {
                                setDeleteRemissionError(null);
                                setPendingDeleteRemission(d.deliveryNumber);
                              }}
                              className="hover:text-destructive-text hover:bg-destructive-subtle"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span
                  className={`text-xs font-medium ${
                    dialogPendingCount > 0 ? 'text-warning-text' : 'text-success-text'
                  }`}
                >
                  {dialogPendingCount > 0
                    ? `${dialogPendingCount} ${dialogPendingCount === 1 ? 'pendiente' : 'pendientes'}`
                    : 'Todas capturadas'}
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={savingRemissions}
                    onClick={() => setRemissionDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant="default"
                    size="lg"
                    disabled={savingRemissions || dialogDirtyCount === 0}
                    aria-busy={savingRemissions || undefined}
                    onClick={() => void handleSaveAllRemissions()}
                  >
                    {savingRemissions ? 'Guardando…' : 'Guardar todas'}
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Dialog>

      <ConfirmDialog
        open={pendingDeleteRemission !== null}
        onClose={() => {
          if (!deletingRemission) setPendingDeleteRemission(null);
        }}
        onConfirm={handleConfirmDeleteRemission}
        title="¿Borrar orden de remisión?"
        description={
          pendingDeleteRemission
            ? `Se eliminará la orden de remisión de la entrega ${pendingDeleteRemission} y volverá a quedar bloqueada para imprimir hasta capturar una nueva.`
            : undefined
        }
        confirmLabel="Sí, borrar"
        cancelLabel="Cancelar"
        confirmVariant="destructive"
        loading={deletingRemission}
        error={deleteRemissionError}
      />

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
