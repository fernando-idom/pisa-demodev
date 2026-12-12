import type React from 'react';
import { Fragment, useEffect, useRef, useState, type SubmitEvent } from 'react';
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
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ClientType,
  DocumentTemplateId,
  NormalizedDelivery,
} from '@pisa/shared';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../components/ui/collapsible';
import { AppDialog } from '../components/ui/dialog';
import { ConfirmDialog } from '../components/ui/alert-dialog';
import { Input } from '../components/ui/input';
import { Kbd } from '../components/ui/kbd';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { StatusBadge } from '../components/ui/status-hex';
import {
  Table,
  TableBody,
  TableCaption,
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
  healthStatus: 'loading' | 'ok' | 'offline';
  onRetryHealth: () => void;
  onOpenMarbetes: (deliveryNumber: string) => void;
}

interface LookupError {
  deliveryNumber: string;
  code: string;
  message: string;
}

interface PdfPreviewState {
  title: string;
  deliveryNumber: string;
  templateId: DocumentTemplateId;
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
  onOpenMarbetes,
}: PrintDeliveryPageProps) {
  const [query, setQuery] = useState('');
  const [lookupErrors, setLookupErrors] = useState<LookupError[]>([]);
  const [printError, setPrintError] = useState<string | null>(null);
  const [printFallback, setPrintFallback] = useState<{
    url: string;
    pendingKeys: string[];
  } | null>(null);
  const [busyLookup, setBusyLookup] = useState(false);
  const [busyPrint, setBusyPrint] = useState<string | null>(null);
  const [expandedSet, setExpandedSet] = useState<Set<string>>(new Set());
  const [singleCollapsed, setSingleCollapsed] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const [remissionDrafts, setRemissionDrafts] = useState<Record<string, string>>({});
  const [remissionDialogOpen, setRemissionDialogOpen] = useState(false);
  const [remissionFocusTarget, setRemissionFocusTarget] = useState<string | null>(null);
  const [savingRemissions, setSavingRemissions] = useState(false);
  const [remissionSubmitAttempted, setRemissionSubmitAttempted] = useState(false);
  const [remissionDialogError, setRemissionDialogError] = useState<string | null>(null);
  const [newRemDelivery, setNewRemDelivery] = useState('');
  const [newRemValue, setNewRemValue] = useState('');
  const [addRemissionOpen, setAddRemissionOpen] = useState(false);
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
  const optionRefs = useRef<Record<number, HTMLButtonElement | null>>({});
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
  const menuItems: Array<{ num: string; label?: string; client?: ClientType }> = [
    ...filteredRecents.map((num) => ({ num })),
    ...(isMockMode
      ? filteredSamples.map((s) => ({ num: s.num, label: s.label, client: s.client }))
      : []),
  ];

  useEffect(() => {
    if (!menuOpen) {
      setActiveOptionIndex(-1);
    } else if (activeOptionIndex >= menuItems.length) {
      setActiveOptionIndex(menuItems.length > 0 ? 0 : -1);
    }
  }, [menuOpen, activeOptionIndex, menuItems.length]);

  useEffect(() => {
    if (!menuOpen || activeOptionIndex < 0) return;
    optionRefs.current[activeOptionIndex]?.scrollIntoView({ block: 'nearest' });
  }, [menuOpen, activeOptionIndex]);

  function getPrintProgress(d: NormalizedDelivery): { printed: number; total: number } {
    const total = d.availableDocuments.length;
    if (total === 0) return { printed: 0, total: 0 };
    if (printedNumbers.has(d.deliveryNumber)) return { printed: total, total };
    let printed = 0;
    for (const doc of d.availableDocuments) {
      if (printedNumbers.has(`${d.deliveryNumber}:${doc.id}`)) printed += 1;
    }
    return { printed, total };
  }

  function findLoadedDelivery(token: string): NormalizedDelivery | undefined {
    const normalized = normalizeDeliveryToken(token);
    return deliveries.find(
      (d) =>
        d.deliveryNumber === token || normalizeDeliveryToken(d.deliveryNumber) === normalized,
    );
  }

  function handleQuickChipClick(token: string) {
    setMenuOpen(false);
    setActiveOptionIndex(-1);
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

  function renderMenuOption(
    num: string,
    optionIndex: number,
    label?: string,
    client?: ClientType,
  ) {
    const loaded = findLoadedDelivery(num);
    const isSelected = Boolean(loaded && selected.has(loaded.deliveryNumber));
    const isActive = optionIndex === activeOptionIndex;
    const resolvedClient = loaded?.clientType ?? client;

    return (
      <button
        key={num}
        id={`delivery-option-${optionIndex}`}
        ref={(el) => {
          optionRefs.current[optionIndex] = el;
        }}
        type="button"
        role="option"
        aria-selected={isSelected}
        disabled={busyLookup}
        onMouseEnter={() => setActiveOptionIndex(optionIndex)}
        onClick={() => handleQuickChipClick(num)}
        className={`w-full min-h-11 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isActive
            ? 'ring-2 ring-ring bg-accent/80'
            : isSelected
              ? 'bg-accent/70 hover:bg-accent'
              : 'hover:bg-secondary/70'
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
      if (
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], dialog[open]',
        )
      ) {
        return;
      }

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

  function handleSearchSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setMenuOpen(false);
    void addDeliveries(query);
  }

  function openRemissionDialog(focusDeliveryNumber?: string) {
    setRemissionDrafts((prev) => {
      const next = { ...prev };
      for (const d of deliveries) {
        if (next[d.deliveryNumber] === undefined) {
          next[d.deliveryNumber] = d.remissionNumber ?? '';
        }
      }
      return next;
    });
    const target =
      focusDeliveryNumber ??
      deliveries.find(isMissingRemission)?.deliveryNumber ??
      deliveries[0]?.deliveryNumber ??
      null;
    setRemissionDialogError(null);
    setRemissionSubmitAttempted(false);
    setAddRemissionOpen(false);
    setNewRemDelivery('');
    setNewRemValue('');
    setRemissionFocusTarget(target);
    setRemissionDialogOpen(true);
  }

  async function handleAddRemissionRow(e: SubmitEvent<HTMLFormElement>) {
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
    setRemissionSubmitAttempted(true);
    const allRows = deliveries.map((d) => ({
      deliveryNumber: d.deliveryNumber,
      value: (remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '').trim(),
      current: d.remissionNumber ?? '',
    }));
    const dirtyEntries = allRows.filter(
      (entry) => entry.value.length > 0 && entry.value !== entry.current,
    );

    if (dirtyEntries.length === 0) {
      const clearedSavedRow = allRows.some(
        (entry) => entry.current.length > 0 && entry.value.length === 0,
      );
      if (clearedSavedRow) {
        setRemissionDialogError(
          'Para borrar una remisión guardada, usa el ícono de papelera en esa fila.',
        );
      } else if (missingRemissionCount === 0) {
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
    setPrintFallback(null);
    inputRef.current?.focus();
  }

  function handleClearRequest() {
    const allPrinted =
      deliveries.length > 0 &&
      deliveries.every((d) => {
        const progress = getPrintProgress(d);
        return progress.total > 0 && progress.printed >= progress.total;
      });
    if (deliveries.length > 1 && !allPrinted) {
      setConfirmClearOpen(true);
    } else {
      clearAll();
    }
  }

  async function triggerAndNotifyPrint(res: PdfResponse, docKeys: string[]): Promise<boolean> {
    const printRes = await triggerPdfPrint(res.blob);
    if (printRes.printed) {
      onMarkPrinted(docKeys);
      toast.success(
        `Enviado a impresión (${res.totalDocuments} docs · folio ${res.sha256.slice(0, 8)})`,
      );
      return true;
    }
    if (printRes.fallbackUrl) {
      setPrintFallback({ url: printRes.fallbackUrl, pendingKeys: docKeys });
    }
    toast.warning('El navegador bloqueó el diálogo automático de impresión.');
    return false;
  }

  async function handleBatchAction(mode: 'print' | 'download') {
    const nums = selectedOrdered.map((d) => d.deliveryNumber);
    if (nums.length === 0) return;

    const docKeys = selectedOrdered.flatMap((d) =>
      d.availableDocuments.map((doc) => `${d.deliveryNumber}:${doc.id}`),
    );
    setBusyPrint(mode);
    setPrintError(null);
    setPrintFallback(null);
    try {
      const res = await api.printBatch(nums);
      if (mode === 'download') {
        onMarkPrinted(docKeys);
        downloadPdfBlob(res.blob, res.filename);
        toast.success(
          `PDF descargado (${res.totalDocuments} docs · folio ${res.sha256.slice(0, 8)})`,
        );
      } else {
        await triggerAndNotifyPrint(res, docKeys);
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
    setPrintFallback(null);
    try {
      const res = await api.printSingle(deliveryNumber, templateId);
      if (mode === 'preview') {
        setPdfPreview({ title: docName, deliveryNumber, templateId, res });
      } else {
        await triggerAndNotifyPrint(res, [`${deliveryNumber}:${templateId}`]);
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

      {/* Buscador scanner-first con Command Combobox */}
      <Card className="p-0">
        <div ref={searchBoxRef} className="relative p-3.5 sm:p-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Label htmlFor="delivery-search" className="sr-only">
                Número de entrega SAP
              </Label>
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
                aria-activedescendant={
                  menuOpen && activeOptionIndex >= 0 && menuItems[activeOptionIndex]
                    ? `delivery-option-${activeOptionIndex}`
                    : undefined
                }
                aria-autocomplete="list"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                sizeVariant="xl"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveOptionIndex(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    if (!hasQuickItems) return;
                    e.preventDefault();
                    if (!menuOpen) {
                      setMenuOpen(true);
                      setActiveOptionIndex(menuItems.length > 0 ? 0 : -1);
                    } else if (menuItems.length > 0) {
                      setActiveOptionIndex((prev) => (prev + 1) % menuItems.length);
                    }
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    if (!menuOpen || menuItems.length === 0) return;
                    e.preventDefault();
                    setActiveOptionIndex((prev) => (prev <= 0 ? menuItems.length - 1 : prev - 1));
                    return;
                  }
                  if (e.key === 'Home' && menuOpen && menuItems.length > 0) {
                    e.preventDefault();
                    setActiveOptionIndex(0);
                    return;
                  }
                  if (e.key === 'End' && menuOpen && menuItems.length > 0) {
                    e.preventDefault();
                    setActiveOptionIndex(menuItems.length - 1);
                    return;
                  }
                  if (
                    e.key === 'Enter' &&
                    menuOpen &&
                    activeOptionIndex >= 0 &&
                    menuItems[activeOptionIndex]
                  ) {
                    e.preventDefault();
                    handleQuickChipClick(menuItems[activeOptionIndex].num);
                  }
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
                  hasQuickItems ? 'pr-40 sm:pr-44' : 'pr-12'
                }`}
              />
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {query.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setQuery('');
                      setActiveOptionIndex(-1);
                      inputRef.current?.focus();
                    }}
                    className="size-10 rounded-md"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </Button>
                )}
                {hasQuickItems && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="default"
                    aria-pressed={menuOpen}
                    onClick={() => setMenuOpen((prev) => !prev)}
                    className="gap-1.5 rounded-md px-3 text-xs font-medium"
                  >
                    <span>{isMockMode ? 'Catálogo' : 'Recientes'}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${
                        menuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </Button>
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
                <Badge key={token} variant="outline" className="min-h-10 font-mono-code pl-3 pr-1 gap-1">
                  <span>{token}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar ${token} de la búsqueda`}
                    onClick={() => removePendingToken(token)}
                    className="size-10 rounded-full hover:text-destructive-text hover:bg-destructive-subtle"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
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
                    {filteredRecents.map((num, idx) => renderMenuOption(num, idx))}
                  </div>
                )}

                {isMockMode && filteredSamples.length > 0 && (
                  <div className="space-y-0.5">
                    <p className="px-2.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Entregas de prueba
                    </p>
                    {filteredSamples.map((s, idx) =>
                      renderMenuOption(s.num, filteredRecents.length + idx, s.label, s.client),
                    )}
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
                <span>↑↓ para navegar · Enter/clic para seleccionar · Esc para cerrar</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-10 px-3 text-xs"
                  onClick={() => setMenuOpen(false)}
                >
                  Listo
                </Button>
              </div>
            </div>
          )}
        </div>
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

      {printFallback && (
        <Alert variant="warning" onDismiss={() => setPrintFallback(null)}>
          <AlertTitle>El navegador bloqueó el diálogo automático de impresión.</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>Abre el PDF en una pestaña nueva para enviarlo manualmente a la impresora.</span>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="bg-card text-foreground hover:bg-background"
            >
              <a
                href={printFallback.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  onMarkPrinted(printFallback.pendingKeys);
                  setPrintFallback(null);
                }}
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Abrir PDF manualmente
              </a>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Estado de carga inicial, estado vacío o tabla de entregas */}
      {busyLookup && deliveries.length === 0 ? (
        <Card className="p-6 gap-3" role="status" aria-label="Consultando entrega en SAP">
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
              <Kbd>F2</Kbd>
              Enfocar escáner
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Kbd>Ctrl + P</Kbd>
              Imprimir seleccionadas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Kbd>Esc</Kbd>
              Limpiar entrada
            </span>
          </div>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>
              <strong className="font-semibold text-foreground">{deliveries.length}</strong>{' '}
              {deliveries.length === 1 ? 'entrega' : 'entregas'} en cola ·{' '}
              <span className="font-mono-code text-foreground font-medium">
                {selectedOrdered.length}
              </span>{' '}
              {selectedOrdered.length === 1 ? 'seleccionada' : 'seleccionadas'}
              {missingRemissionCount > 0 && (
                <span className="text-warning-text font-medium">
                  {' '}
                  · {missingRemissionCount} sin remisión
                </span>
              )}
            </p>
          </div>

          <TableWrapper labelledBy="deliveries-table-caption">
            <Table>
              <TableCaption id="deliveries-table-caption" className="sr-only">
                Entregas cargadas para impresión
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-12">
                    <Checkbox
                      aria-label="Seleccionar todas las entregas"
                      checked={deliveries.length > 0 && selectedOrdered.length === deliveries.length}
                      indeterminate={
                        selectedOrdered.length > 0 && selectedOrdered.length < deliveries.length
                      }
                      onCheckedChange={toggleAll}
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
                  const printProgress = getPrintProgress(d);
                  const isFullyPrinted =
                    printProgress.total > 0 && printProgress.printed >= printProgress.total;
                  const isPartiallyPrinted =
                    printProgress.printed > 0 && printProgress.printed < printProgress.total;

                  return (
                    <Fragment key={d.deliveryNumber}>
                      <TableRow className="hover:bg-background/50">
                        <TableCell data-label="Sel">
                          <Checkbox
                            aria-label={`Seleccionar entrega ${d.deliveryNumber}`}
                            checked={selected.has(d.deliveryNumber)}
                            onCheckedChange={() => toggleOne(d.deliveryNumber)}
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
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {d.hasAlternateAddress && (
                                <StatusBadge tone="warning" label="Domicilio alterno aplicado" />
                              )}
                              {d.remissionNumber?.trim() ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openRemissionDialog(d.deliveryNumber)}
                                  title="Editar orden de remisión"
                                  className="border-success-border bg-success-subtle text-success-text hover:bg-success-subtle/80"
                                >
                                  <span>Remisión:</span>
                                  <span className="font-mono-code">{d.remissionNumber}</span>
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openRemissionDialog(d.deliveryNumber)}
                                  className={
                                    d.clientType === 'BIENESTAR'
                                      ? 'border-warning-border bg-warning-subtle text-warning-text hover:bg-warning-subtle/80'
                                      : undefined
                                  }
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  Capturar remisión
                                  <span className="sr-only"> de {d.deliveryNumber}</span>
                                </Button>
                              )}
                              {isFullyPrinted && <StatusBadge tone="success" label="Impreso" />}
                              {isPartiallyPrinted && (
                                <StatusBadge
                                  tone="warning"
                                  label={`Parcial (${printProgress.printed}/${printProgress.total})`}
                                />
                              )}
                            </div>
                        </TableCell>
                        <TableCell data-label="Partidas" className="font-mono-code whitespace-nowrap">
                          {d.items.length} {d.items.length === 1 ? 'partida' : 'partidas'}
                        </TableCell>
                        <TableCell data-label="Formatos">
                          <span className="font-mono-code text-xs text-muted-foreground">
                            {d.availableDocuments.map((doc) => doc.shortLabel).join(' · ')}
                          </span>
                        </TableCell>
                        <TableCell data-label="Acciones" className="text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              title='Abrir marbetes 4×6"'
                              aria-label={`Abrir marbetes de entrega ${d.deliveryNumber}`}
                              onClick={() => onOpenMarbetes(d.deliveryNumber)}
                            >
                              <Tag className="w-4 h-4" aria-hidden="true" />
                            </Button>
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

                              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">
                                Partidas y caducidades
                              </p>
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

                              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">
                                Formatos individuales disponibles
                              </p>
                              {isMissingRemission(d) && (
                                <Alert variant="warning" className="mb-3 items-center">
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <p className="text-xs font-medium">
                                      Captura la orden de remisión de {d.deliveryNumber} para
                                      habilitar la vista previa e impresión de estos formatos.
                                    </p>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => openRemissionDialog(d.deliveryNumber)}
                                      className="border-warning-border bg-card text-warning-text hover:bg-background"
                                    >
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                      Capturar remisión
                                    </Button>
                                  </div>
                                </Alert>
                              )}
                              <div className="grid sm:grid-cols-2 gap-3">
                                {d.availableDocuments.map((doc) => {
                                  const previewKey = `${d.deliveryNumber}:${doc.id}:preview`;
                                  const printKey = `${d.deliveryNumber}:${doc.id}:print`;
                                  const missingRemission = isMissingRemission(d);
                                  const isDocPrinted =
                                    printedNumbers.has(d.deliveryNumber) ||
                                    printedNumbers.has(`${d.deliveryNumber}:${doc.id}`);

                                  return (
                                    <Card
                                      key={doc.id}
                                      className="p-4 flex flex-col justify-between gap-3"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2 min-h-5">
                                          {isDocPrinted ? (
                                            <StatusBadge tone="success" label="Impreso" />
                                          ) : (
                                            <span className="font-mono-code text-xs font-semibold text-primary">
                                              {doc.shortLabel}
                                            </span>
                                          )}
                                          <span className="font-mono-code text-xs text-muted-foreground">
                                            {doc.version}
                                          </span>
                                        </div>
                                        <h3 className="text-base font-bold text-foreground mt-1.5">
                                          {doc.name}
                                        </h3>
                                        <p className="text-sm-pisa text-muted-foreground mt-1">
                                          {doc.description}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-2.5 pt-2 border-t border-border">
                                        <Button
                                          variant="outline"
                                          size="lg"
                                          className="flex-1"
                                          disabled={missingRemission || busyPrint !== null}
                                          aria-busy={busyPrint === previewKey || undefined}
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
                                          aria-busy={busyPrint === printKey || undefined}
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
                                <Card className="p-4 flex flex-col justify-between gap-3">
                                  <div>
                                    <div className="flex items-center justify-between gap-2 min-h-5">
                                      <span className="font-mono-code text-xs font-semibold text-primary">
                                        Etiqueta 4×6&quot;
                                      </span>
                                      <span className="font-mono-code text-xs text-muted-foreground">
                                        1 por copia
                                      </span>
                                    </div>
                                    <h3 className="text-base font-bold text-foreground mt-1.5">
                                      Marbetes de la entrega
                                    </h3>
                                    <p className="text-sm-pisa text-muted-foreground mt-1">
                                      Etiquetas colectivas 4×6&quot; para las {d.items.length}{' '}
                                      {d.items.length === 1 ? 'partida' : 'partidas'} cargadas de
                                      esta entrega.
                                    </p>
                                  </div>

                                  <div className="pt-2 border-t border-border">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="lg"
                                      className="w-full"
                                      onClick={() => onOpenMarbetes(d.deliveryNumber)}
                                    >
                                      <Tag className="w-4 h-4" aria-hidden="true" />
                                      Configurar e imprimir marbetes
                                    </Button>
                                  </div>
                                </Card>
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
                {totalDocumentsCount === 1 ? 'documento' : 'documentos'}
              </p>
              {missingRemissionSelected.length > 0 ? (
                <p className="text-xs text-warning-text font-medium mt-0.5">
                  Falta orden de remisión en:{' '}
                  {missingRemissionSelected.map((d) => d.deliveryNumber).join(', ')}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Se registra en bitácora con tu usuario al imprimir o descargar.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {deliveries.length > 0 && (
                <Button
                  variant={missingRemissionSelected.length > 0 ? 'secondary' : 'outline'}
                  size="lg"
                  onClick={() =>
                    openRemissionDialog(
                      missingRemissionSelected[0]?.deliveryNumber ?? deliveries[0]?.deliveryNumber,
                    )
                  }
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  {missingRemissionSelected.length > 0
                    ? `Capturar remisiones (${missingRemissionSelected.length})`
                    : `Remisiones (${deliveries.length})`}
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
                aria-busy={busyPrint === 'download' || undefined}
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
                aria-busy={busyPrint === 'print' || undefined}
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
            Atajos: <Kbd>F2</Kbd> enfocar escáner · <Kbd>Ctrl+P</Kbd> imprimir · <Kbd>Esc</Kbd>{' '}
            limpiar entrada
          </p>
        </>
      )}

      <AppDialog
        open={pdfPreview !== null}
        onClose={() => setPdfPreview(null)}
        title={pdfPreview?.title ?? 'Vista previa del documento'}
        description={
          pdfPreview
            ? `Entrega ${pdfPreview.deliveryNumber} · folio ${pdfPreview.res.sha256.slice(0, 8)}`
            : undefined
        }
        maxWidthClass="sm:max-w-[min(960px,calc(100vw-2rem))]"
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
                  void triggerAndNotifyPrint(pdfPreview.res, [
                    `${pdfPreview.deliveryNumber}:${pdfPreview.templateId}`,
                  ]);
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
      </AppDialog>

      <AppDialog
        open={remissionDialogOpen}
        onClose={() => {
          if (!savingRemissions) setRemissionDialogOpen(false);
        }}
        title="Órdenes de remisión"
        description={`${deliveries.length} ${deliveries.length === 1 ? 'entrega' : 'entregas'} en cola · Pulsa Enter o Tab para pasar a la siguiente fila.`}
        error={remissionDialogError}
        maxWidthClass="sm:max-w-[min(860px,calc(100vw-2rem))]"
      >
        {(() => {
          const dialogPendingCount = deliveries.filter(
            (d) =>
              d.clientType === 'BIENESTAR' &&
              !(remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '').trim(),
          ).length;
          const dialogDirtyCount = deliveries.filter((d) => {
            const val = (remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '').trim();
            return val.length > 0 && val !== (d.remissionNumber ?? '');
          }).length;

          return (
            <div>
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
                    {deliveries.map((d, idx) => {
                      const draft = remissionDrafts[d.deliveryNumber] ?? d.remissionNumber ?? '';
                      const isEmpty = !draft.trim();
                      const nextDelivery = deliveries[idx + 1]?.deliveryNumber;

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
                            <Label
                              htmlFor={`batch-remission-${d.deliveryNumber}`}
                              className="sr-only"
                            >
                              Orden de remisión de entrega {d.deliveryNumber}
                            </Label>
                            <Input
                              ref={(el) => {
                                remissionInputRefs.current[d.deliveryNumber] = el;
                              }}
                              id={`batch-remission-${d.deliveryNumber}`}
                              type="text"
                              autoComplete="off"
                              spellCheck={false}
                              value={draft}
                              error={
                                remissionSubmitAttempted &&
                                isEmpty &&
                                d.clientType === 'BIENESTAR'
                              }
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
                                  return;
                                }
                                const firstEmpty = deliveries.find(
                                  (row) =>
                                    !(
                                      remissionDrafts[row.deliveryNumber] ??
                                      row.remissionNumber ??
                                      ''
                                    ).trim(),
                                )?.deliveryNumber;
                                if (firstEmpty && firstEmpty !== d.deliveryNumber) {
                                  const emptyEl = remissionInputRefs.current[firstEmpty];
                                  emptyEl?.focus();
                                  emptyEl?.select();
                                  return;
                                }
                                void handleSaveAllRemissions();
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

              <Collapsible
                open={addRemissionOpen}
                onOpenChange={setAddRemissionOpen}
                className="mt-3 rounded-lg border border-border bg-card-header px-3 py-2"
              >
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto w-full justify-between px-0 py-1 text-xs font-semibold text-foreground hover:bg-transparent"
                  >
                    <span>Agregar otra entrega a la cola</span>
                    <ChevronDown
                      className={`w-4 h-4 text-muted-foreground transition-transform ${
                        addRemissionOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <form
                    onSubmit={(e) => void handleAddRemissionRow(e)}
                    className="mt-2.5 flex flex-col sm:flex-row gap-2"
                  >
                    <Label htmlFor="new-rem-delivery" className="sr-only">
                      Número de entrega
                    </Label>
                    <Input
                      id="new-rem-delivery"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={newRemDelivery}
                      disabled={addingRemRow || savingRemissions}
                      onChange={(e) => setNewRemDelivery(e.target.value)}
                      placeholder="Núm. entrega…"
                      className="h-9 sm:w-48 font-mono-code text-xs placeholder:font-sans"
                    />
                    <Label htmlFor="new-rem-value" className="sr-only">
                      Orden de remisión
                    </Label>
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
                </CollapsibleContent>
              </Collapsible>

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
      </AppDialog>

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
