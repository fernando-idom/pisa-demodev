import { useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { Building2, Check, ChevronsUpDown, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import type {
  AlternateAddress,
  LegalRepresentative,
  SapCenter,
  UpsertAlternateAddress,
  UpsertLegalRepresentative,
  UpsertSapCenter,
} from '@pisa/shared';
import { Alert } from '../components/ui/alert';
import { ConfirmDialog } from '../components/ui/alert-dialog';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../components/ui/command';
import { AppDialog, DialogFooter } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Separator } from '../components/ui/separator';
import { Skeleton } from '../components/ui/skeleton';
import { StatusBadge, StatusHex } from '../components/ui/status-hex';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Textarea } from '../components/ui/textarea';
import { api } from '../lib/api';
import { cn } from '../lib/utils';

export interface MaintenancePageProps {
  onCentersChanged: () => void;
  onAddressesChanged: () => void;
}

type TabKey = 'addresses' | 'centers';
type CentersSubTabKey = 'centers' | 'representatives';

const EMPTY_ADDRESS: UpsertAlternateAddress = {
  sapClientId: '',
  hospitalName: '',
  sapAddressRef: '',
  overrideAddress: '',
};

const EMPTY_CENTER: UpsertSapCenter = {
  code: '',
  name: '',
  societyName: '',
  erpSystem: '',
  representativeId: null,
};

const EMPTY_REPRESENTATIVE: UpsertLegalRepresentative = {
  representativeName: '',
  roleTitle: '',
  sealCode: '',
};

const SOCIETY_CATALOG: ReadonlyArray<{ code: string; legalName: string }> = [
  { code: 'PISA', legalName: 'Laboratorios PiSA, S.A. de C.V.' },
  { code: 'AMSA', legalName: 'Antibióticos de México, S.A. de C.V.' },
  { code: 'IARE', legalName: 'IARE de Occidente, S.A. de C.V.' },
  { code: 'DIMESA', legalName: 'Dist. Int. de Medic. Eq. Méd., S.A. de C.V.' },
  { code: 'TECNOMED', legalName: 'Distribuidor Médico Tecnomed, S.A. de C.V.' },
  { code: 'SAFE', legalName: 'Servicios Adm. Farmacéuticos Especializados' },
  { code: 'SANEFRO', legalName: 'Sanefro, S.A. de C.V.' },
  { code: 'BIOCLON', legalName: 'Instituto Bioclon, S.A. de C.V.' },
];

const SOCIETY_LEGAL_NAME_BY_CODE = new Map(
  SOCIETY_CATALOG.map((item) => [item.code.toUpperCase(), item.legalName]),
);

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

interface RepresentativeComboboxProps {
  id?: string;
  ariaLabel: string;
  representatives: LegalRepresentative[];
  value: string | null;
  onSelect: (representativeId: string | null) => void;
  onCreateNew?: () => void;
  disabled?: boolean;
  portaled?: boolean;
  fullWidth?: boolean;
  clearLabel?: string;
}

function RepresentativeCombobox({
  id,
  ariaLabel,
  representatives,
  value,
  onSelect,
  onCreateNew,
  disabled = false,
  portaled = true,
  fullWidth = false,
  clearLabel = 'Quitar representante asignado',
}: RepresentativeComboboxProps) {
  const [open, setOpen] = useState(false);
  const selectedRep = useMemo(
    () => (value ? representatives.find((r) => r.id === value) ?? null : null),
    [representatives, value],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          size="default"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            'justify-between gap-2 font-normal text-left px-3',
            fullWidth ? 'w-full h-11' : 'w-full min-w-[230px] max-w-[320px] h-10',
            !selectedRep &&
              'border-warning-border bg-warning-subtle/60 text-warning-text hover:bg-warning-subtle hover:text-warning-text',
          )}
        >
          <span className="flex items-center gap-2 min-w-0">
            <StatusHex tone={selectedRep ? 'success' : 'warning'} size={9} />
            <span
              className={cn(
                'truncate',
                selectedRep ? 'font-semibold text-foreground' : 'font-medium',
              )}
            >
              {selectedRep ? selectedRep.representativeName : 'Seleccionar representante…'}
            </span>
          </span>
          <ChevronsUpDown className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        portaled={portaled}
        className="w-[320px] sm:w-[370px] p-0"
      >
        <Command>
          <CommandInput placeholder="Buscar por nombre, cargo o sello…" />
          <CommandList className="max-h-64">
            <CommandEmpty>No hay representantes que coincidan.</CommandEmpty>
            <CommandGroup>
              {representatives.map((rep) => {
                const isSelected = rep.id === value;
                return (
                  <CommandItem
                    key={rep.id}
                    value={rep.representativeName}
                    keywords={[rep.roleTitle, rep.sealCode]}
                    selected={isSelected}
                    onSelect={() => {
                      setOpen(false);
                      onSelect(rep.id);
                    }}
                    className="items-start py-2"
                  >
                    <Check
                      className={cn(
                        'size-4 mt-0.5 shrink-0 text-primary',
                        isSelected ? 'opacity-100' : 'opacity-0',
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground leading-snug truncate">
                        {rep.representativeName}
                      </p>
                      <p className="text-xs text-muted-foreground leading-snug truncate">
                        {rep.roleTitle}
                        {rep.sealCode.trim() && (
                          <>
                            {' · '}
                            <span className="font-mono-code">{rep.sealCode}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>

        {(value !== null || onCreateNew) && (
          <>
            <Separator />
            <div className="p-1.5 space-y-1 bg-card-header/60 rounded-b-lg">
              {value !== null && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOpen(false);
                    onSelect(null);
                  }}
                  className="w-full justify-start text-destructive hover:text-destructive hover:bg-destructive-subtle"
                >
                  {clearLabel}
                </Button>
              )}
              {onCreateNew && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOpen(false);
                    onCreateNew();
                  }}
                  className="w-full justify-start text-primary hover:text-primary hover:bg-accent"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Registrar nuevo representante…
                </Button>
              )}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

interface SocietyComboboxProps {
  id?: string;
  options: ReadonlyArray<{ code: string; legalName: string }>;
  value: string;
  onSelect: (societyCode: string) => void;
}

function SocietyCombobox({ id, options, value, onSelect }: SocietyComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const trimmedUpper = query.trim().toUpperCase();
  const hasExactMatch = options.some((o) => o.code.toUpperCase() === trimmedUpper);
  const selectedOption = options.find((o) => o.code.toUpperCase() === value.trim().toUpperCase());

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          size="default"
          role="combobox"
          aria-expanded={open}
          aria-label="Seleccionar sociedad"
          className="w-full h-11 justify-between gap-2 font-normal text-left px-3.5"
        >
          <span className="truncate">
            {value.trim() ? (
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className="font-mono-code font-semibold text-foreground">{value}</span>
                {selectedOption && (
                  <span className="text-xs text-muted-foreground truncate">
                    · {selectedOption.legalName}
                  </span>
                )}
              </span>
            ) : (
              <span className="text-muted-foreground">Seleccionar sociedad…</span>
            )}
          </span>
          <ChevronsUpDown className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" portaled={false} className="w-[340px] sm:w-[420px] p-0">
        <Command>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Buscar sociedad (PISA, AMSA, TECNOMED…)"
          />
          <CommandList className="max-h-60">
            <CommandEmpty>No hay sociedades en catálogo con ese nombre.</CommandEmpty>
            <CommandGroup>
              {options.map((soc) => {
                const isSelected = soc.code.toUpperCase() === value.trim().toUpperCase();
                return (
                  <CommandItem
                    key={soc.code}
                    value={soc.code}
                    keywords={[soc.legalName]}
                    selected={isSelected}
                    onSelect={() => {
                      setOpen(false);
                      setQuery('');
                      onSelect(soc.code);
                    }}
                    className="items-start py-2"
                  >
                    <Check
                      className={cn(
                        'size-4 mt-0.5 shrink-0 text-primary',
                        isSelected ? 'opacity-100' : 'opacity-0',
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono-code font-semibold text-foreground leading-snug">
                        {soc.code}
                      </p>
                      <p className="text-xs text-muted-foreground leading-snug truncate">
                        {soc.legalName}
                      </p>
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>

        {trimmedUpper.length > 0 && !hasExactMatch && (
          <>
            <Separator />
            <div className="p-1.5 bg-card-header/60 rounded-b-lg">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setOpen(false);
                  setQuery('');
                  onSelect(trimmedUpper);
                }}
                className="w-full justify-start text-primary hover:text-primary hover:bg-accent"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>
                  Usar nueva sociedad <strong className="font-mono-code">{trimmedUpper}</strong>
                </span>
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

interface PendingRepAssignment {
  center: SapCenter;
  previousRep: LegalRepresentative | null;
  nextRep: LegalRepresentative | null;
}

export function MaintenancePage({ onCentersChanged, onAddressesChanged }: MaintenancePageProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('addresses');
  const [centersSubTab, setCentersSubTab] = useState<CentersSubTabKey>('centers');

  const [addresses, setAddresses] = useState<AlternateAddress[]>([]);
  const [centers, setCenters] = useState<SapCenter[]>([]);
  const [representatives, setRepresentatives] = useState<LegalRepresentative[]>([]);

  const [addressFilter, setAddressFilter] = useState('');
  const [centerFilter, setCenterFilter] = useState('');
  const [societyFilter, setSocietyFilter] = useState<string>('__ALL__');
  const [repFilter, setRepFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dialog state: Alternate Address create/edit
  const addrSapInputRef = useRef<HTMLInputElement>(null);
  const [addrDialogOpen, setAddrDialogOpen] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrForm, setAddrForm] = useState<UpsertAlternateAddress>(EMPTY_ADDRESS);
  const [savingAddr, setSavingAddr] = useState(false);
  const [addrDialogError, setAddrDialogError] = useState<string | null>(null);

  // ConfirmDialog state: Alternate Address delete
  const [pendingDeleteAddr, setPendingDeleteAddr] = useState<AlternateAddress | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteDialogError, setDeleteDialogError] = useState<string | null>(null);

  // Dialog state: SAP Center create/edit & delete
  const centerCodeInputRef = useRef<HTMLInputElement>(null);
  const [centerDialogOpen, setCenterDialogOpen] = useState(false);
  const [editingCenterCode, setEditingCenterCode] = useState<string | null>(null);
  const [centerForm, setCenterForm] = useState<UpsertSapCenter>(EMPTY_CENTER);
  const [savingCenter, setSavingCenter] = useState(false);
  const [centerDialogError, setCenterDialogError] = useState<string | null>(null);

  const [pendingDeleteCenter, setPendingDeleteCenter] = useState<SapCenter | null>(null);
  const [deletingCenterCode, setDeletingCenterCode] = useState<string | null>(null);
  const [deleteCenterError, setDeleteCenterError] = useState<string | null>(null);

  // Inline assignment & ConfirmDialog state: Center -> Representative
  const [assigningCenterCode, setAssigningCenterCode] = useState<string | null>(null);
  const [pendingAssignment, setPendingAssignment] = useState<PendingRepAssignment | null>(null);
  const [confirmingAssignment, setConfirmingAssignment] = useState(false);
  const [assignmentDialogError, setAssignmentDialogError] = useState<string | null>(null);

  // Dialog state: Legal Representative create/edit & delete
  const repNameInputRef = useRef<HTMLInputElement>(null);
  const [repDialogOpen, setRepDialogOpen] = useState(false);
  const [editingRepId, setEditingRepId] = useState<string | null>(null);
  const [targetAssignCenterCode, setTargetAssignCenterCode] = useState<string | null>(null);
  const [repForm, setRepForm] = useState<UpsertLegalRepresentative>(EMPTY_REPRESENTATIVE);
  const [savingRep, setSavingRep] = useState(false);
  const [repDialogError, setRepDialogError] = useState<string | null>(null);

  const [pendingDeleteRep, setPendingDeleteRep] = useState<LegalRepresentative | null>(null);
  const [deletingRepId, setDeletingRepId] = useState<string | null>(null);
  const [deleteRepError, setDeleteRepError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [addrData, centerData, repData] = await Promise.all([
        api.listAddresses(),
        api.listCenters(),
        api.listRepresentatives(),
      ]);
      setAddresses(addrData);
      setCenters(centerData);
      setRepresentatives(repData);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Error al cargar tablas de mantenimiento.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const repById = useMemo(
    () => new Map(representatives.map((r) => [r.id, r])),
    [representatives],
  );

  const centersByRepId = useMemo(() => {
    const map = new Map<string, SapCenter[]>();
    for (const center of centers) {
      if (!center.representativeId) continue;
      const list = map.get(center.representativeId);
      if (list) list.push(center);
      else map.set(center.representativeId, [center]);
    }
    return map;
  }, [centers]);

  const societies = useMemo(
    () =>
      Array.from(new Set(centers.map((c) => c.societyName).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [centers],
  );

  const societyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of centers) {
      if (!c.societyName) continue;
      counts.set(c.societyName, (counts.get(c.societyName) ?? 0) + 1);
    }
    return counts;
  }, [centers]);

  const societyOptions = useMemo(() => {
    const known = new Set(SOCIETY_CATALOG.map((s) => s.code.toUpperCase()));
    const extras = societies
      .filter((soc) => !known.has(soc.toUpperCase()))
      .map((soc) => ({ code: soc, legalName: 'Sociedad personalizada registrada' }));
    return [...SOCIETY_CATALOG, ...extras];
  }, [societies]);

  const unassignedCenters = useMemo(
    () => centers.filter((c) => !c.representativeId),
    [centers],
  );

  useEffect(() => {
    if (societyFilter === '__UNASSIGNED__' && unassignedCenters.length === 0) {
      setSocietyFilter('__ALL__');
    }
  }, [societyFilter, unassignedCenters.length]);

  const normalizedAddrFilter = addressFilter.trim().toLowerCase();
  const filteredAddresses = normalizedAddrFilter
    ? addresses.filter(
        (addr) =>
          addr.sapClientId.toLowerCase().includes(normalizedAddrFilter) ||
          addr.hospitalName.toLowerCase().includes(normalizedAddrFilter) ||
          addr.overrideAddress.toLowerCase().includes(normalizedAddrFilter),
      )
    : addresses;

  const normalizedCenterFilter = centerFilter.trim().toLowerCase();
  const filteredCenters = useMemo(() => {
    return centers.filter((center) => {
      if (societyFilter === '__UNASSIGNED__' && center.representativeId) return false;
      if (
        societyFilter !== '__ALL__' &&
        societyFilter !== '__UNASSIGNED__' &&
        center.societyName !== societyFilter
      ) {
        return false;
      }
      if (!normalizedCenterFilter) return true;
      const assignedRep = center.representativeId ? repById.get(center.representativeId) : null;
      const legalSociety =
        SOCIETY_LEGAL_NAME_BY_CODE.get(center.societyName.toUpperCase()) ?? '';
      return (
        center.code.toLowerCase().includes(normalizedCenterFilter) ||
        center.name.toLowerCase().includes(normalizedCenterFilter) ||
        center.societyName.toLowerCase().includes(normalizedCenterFilter) ||
        legalSociety.toLowerCase().includes(normalizedCenterFilter) ||
        center.erpSystem.toLowerCase().includes(normalizedCenterFilter) ||
        (assignedRep?.representativeName.toLowerCase().includes(normalizedCenterFilter) ?? false) ||
        (assignedRep?.sealCode.toLowerCase().includes(normalizedCenterFilter) ?? false)
      );
    });
  }, [centers, societyFilter, normalizedCenterFilter, repById]);

  const normalizedRepFilter = repFilter.trim().toLowerCase();
  const filteredRepresentatives = useMemo(() => {
    if (!normalizedRepFilter) return representatives;
    return representatives.filter((rep) => {
      const assignedCenters = centersByRepId.get(rep.id) ?? [];
      return (
        rep.representativeName.toLowerCase().includes(normalizedRepFilter) ||
        rep.roleTitle.toLowerCase().includes(normalizedRepFilter) ||
        rep.sealCode.toLowerCase().includes(normalizedRepFilter) ||
        assignedCenters.some(
          (c) =>
            c.code.toLowerCase().includes(normalizedRepFilter) ||
            c.societyName.toLowerCase().includes(normalizedRepFilter),
        )
      );
    });
  }, [representatives, normalizedRepFilter, centersByRepId]);

  // --- Addresses CRUD ---
  function openNewAddress() {
    setEditingAddrId(null);
    setAddrForm(EMPTY_ADDRESS);
    setAddrDialogError(null);
    setAddrDialogOpen(true);
  }

  function openEditAddress(addr: AlternateAddress) {
    setEditingAddrId(addr.id);
    setAddrForm({
      sapClientId: addr.sapClientId,
      hospitalName: addr.hospitalName,
      sapAddressRef: addr.sapAddressRef,
      overrideAddress: addr.overrideAddress,
    });
    setAddrDialogError(null);
    setAddrDialogOpen(true);
  }

  function closeAddressDialog() {
    setAddrDialogOpen(false);
    setAddrDialogError(null);
  }

  async function saveAddress(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: UpsertAlternateAddress = {
      sapClientId: addrForm.sapClientId.trim(),
      hospitalName: addrForm.hospitalName.trim(),
      sapAddressRef: addrForm.sapAddressRef.trim(),
      overrideAddress: addrForm.overrideAddress.trim(),
    };

    if (!payload.sapClientId || !payload.hospitalName || !payload.overrideAddress) {
      setAddrDialogError('Completa la clave de cliente SAP, el hospital y la dirección real de entrega.');
      return;
    }

    setSavingAddr(true);
    setAddrDialogError(null);
    try {
      if (editingAddrId) {
        const updated = await api.updateAddress(editingAddrId, payload);
        setAddresses((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      } else {
        const created = await api.createAddress(payload);
        setAddresses((prev) => [...prev, created]);
      }
      const wasEditing = Boolean(editingAddrId);
      closeAddressDialog();
      toast.success(wasEditing ? 'Dirección alterna actualizada.' : 'Dirección alterna registrada.');
      onAddressesChanged();
    } catch (err: unknown) {
      setAddrDialogError(getErrorMessage(err, 'No se pudo guardar la dirección alterna.'));
    } finally {
      setSavingAddr(false);
    }
  }

  function requestDeleteAddress(addr: AlternateAddress) {
    setDeleteDialogError(null);
    setPendingDeleteAddr(addr);
  }

  async function confirmDeleteAddress() {
    if (!pendingDeleteAddr) return;
    const target = pendingDeleteAddr;
    setDeletingId(target.id);
    setDeleteDialogError(null);
    try {
      await api.deleteAddress(target.id);
      setAddresses((prev) => prev.filter((a) => a.id !== target.id));
      setPendingDeleteAddr(null);
      toast.success('Dirección alterna eliminada.');
      onAddressesChanged();
    } catch (err: unknown) {
      setDeleteDialogError(getErrorMessage(err, 'No se pudo eliminar la dirección alterna.'));
    } finally {
      setDeletingId(null);
    }
  }

  // --- Centers CRUD ---
  function openNewCenter() {
    setEditingCenterCode(null);
    setCenterForm(EMPTY_CENTER);
    setCenterDialogError(null);
    setCenterDialogOpen(true);
  }

  function openEditCenter(center: SapCenter) {
    setEditingCenterCode(center.code);
    setCenterForm({
      code: center.code,
      name: center.name,
      societyName: center.societyName,
      erpSystem: center.erpSystem,
      representativeId: center.representativeId,
    });
    setCenterDialogError(null);
    setCenterDialogOpen(true);
  }

  function closeCenterDialog() {
    setCenterDialogOpen(false);
    setEditingCenterCode(null);
    setCenterDialogError(null);
  }

  async function saveCenter(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: UpsertSapCenter = {
      code: centerForm.code.trim().toUpperCase(),
      name: centerForm.name.trim(),
      societyName: centerForm.societyName.trim(),
      erpSystem: centerForm.erpSystem.trim(),
      representativeId: centerForm.representativeId || null,
    };

    if (!payload.code || !payload.name || !payload.societyName) {
      setCenterDialogError('Completa el código SAP (WERKS), la sociedad y el nombre del centro.');
      return;
    }

    setSavingCenter(true);
    setCenterDialogError(null);
    try {
      let saved: SapCenter;
      if (editingCenterCode) {
        saved = await api.updateCenter(editingCenterCode, {
          name: payload.name,
          societyName: payload.societyName,
          erpSystem: payload.erpSystem,
          representativeId: payload.representativeId,
        });
        toast.success(`Centro ${saved.code} actualizado.`);
      } else {
        saved = await api.createCenter(payload);
        toast.success(`Centro ${saved.code} registrado.`);
      }
      const list = await api.listCenters();
      setCenters(list);
      onCentersChanged();
      closeCenterDialog();
    } catch (err: unknown) {
      setCenterDialogError(getErrorMessage(err, 'No se pudo guardar el centro SAP.'));
    } finally {
      setSavingCenter(false);
    }
  }

  function requestDeleteCenter(center: SapCenter) {
    setDeleteCenterError(null);
    setPendingDeleteCenter(center);
  }

  async function confirmDeleteCenter() {
    if (!pendingDeleteCenter) return;
    const target = pendingDeleteCenter;
    setDeletingCenterCode(target.code);
    setDeleteCenterError(null);
    try {
      await api.deleteCenter(target.code);
      const centerList = await api.listCenters();
      setCenters(centerList);
      onCentersChanged();
      setPendingDeleteCenter(null);
      toast.success(`Centro ${target.code} eliminado.`);
    } catch (err: unknown) {
      setDeleteCenterError(getErrorMessage(err, 'No se pudo eliminar el centro SAP.'));
    } finally {
      setDeletingCenterCode(null);
    }
  }

  // --- Center -> Representative Assignment ---
  async function commitCenterAssignment(center: SapCenter, representativeId: string | null) {
    const updated = await api.assignCenterRepresentative(center.code, representativeId);
    setCenters((prev) => prev.map((c) => (c.code === updated.code ? updated : c)));
    onCentersChanged();
    const rep = representativeId ? repById.get(representativeId) : null;
    if (rep) {
      toast.success(`Centro ${updated.code} asignado a ${rep.representativeName}.`);
    } else {
      toast.success(`Se quitó el representante asignado del centro ${updated.code}.`);
    }
  }

  async function handleSelectCenterRep(center: SapCenter, nextRepId: string | null) {
    if (center.representativeId === nextRepId) return;

    const previousRep = center.representativeId
      ? repById.get(center.representativeId) ?? null
      : null;
    const nextRep = nextRepId ? repById.get(nextRepId) ?? null : null;

    // Require explicit confirmation when replacing or clearing an already-assigned titular
    if (center.representativeId !== null) {
      setAssignmentDialogError(null);
      setPendingAssignment({ center, previousRep, nextRep });
      return;
    }

    setAssigningCenterCode(center.code);
    try {
      await commitCenterAssignment(center, nextRepId);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, `No se pudo asignar el representante a ${center.code}.`));
    } finally {
      setAssigningCenterCode(null);
    }
  }

  async function confirmCenterAssignment() {
    if (!pendingAssignment) return;
    const { center, nextRep } = pendingAssignment;
    setConfirmingAssignment(true);
    setAssignmentDialogError(null);
    try {
      await commitCenterAssignment(center, nextRep?.id ?? null);
      setPendingAssignment(null);
    } catch (err: unknown) {
      setAssignmentDialogError(
        getErrorMessage(err, `No se pudo actualizar el titular de ${center.code}.`),
      );
    } finally {
      setConfirmingAssignment(false);
    }
  }

  // --- Legal Representatives CRUD ---
  function openNewRepresentative(assignToCenterCode: string | null = null) {
    setEditingRepId(null);
    setTargetAssignCenterCode(assignToCenterCode);
    setRepForm(EMPTY_REPRESENTATIVE);
    setRepDialogError(null);
    setRepDialogOpen(true);
  }

  function openEditRepresentative(rep: LegalRepresentative) {
    setEditingRepId(rep.id);
    setTargetAssignCenterCode(null);
    setRepForm({
      representativeName: rep.representativeName,
      roleTitle: rep.roleTitle,
      sealCode: rep.sealCode,
    });
    setRepDialogError(null);
    setRepDialogOpen(true);
  }

  function closeRepDialog() {
    setRepDialogOpen(false);
    setEditingRepId(null);
    setTargetAssignCenterCode(null);
    setRepDialogError(null);
  }

  async function saveRepresentative(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: UpsertLegalRepresentative = {
      representativeName: repForm.representativeName.trim(),
      roleTitle: repForm.roleTitle.trim(),
      sealCode: repForm.sealCode.trim(),
    };

    if (!payload.representativeName || !payload.roleTitle) {
      setRepDialogError('Completa el nombre del apoderado legal y su cargo.');
      return;
    }

    setSavingRep(true);
    setRepDialogError(null);
    try {
      if (editingRepId) {
        await api.updateRepresentative(editingRepId, payload);
        toast.success(`Representante ${payload.representativeName} actualizado.`);
      } else {
        const created = await api.createRepresentative(payload);
        if (targetAssignCenterCode) {
          await api.assignCenterRepresentative(targetAssignCenterCode, created.id);
          toast.success(
            `Representante ${created.representativeName} registrado y asignado al centro ${targetAssignCenterCode}.`,
          );
        } else {
          toast.success(`Representante ${created.representativeName} registrado en el padrón.`);
        }
      }

      const [repList, centerList] = await Promise.all([
        api.listRepresentatives(),
        api.listCenters(),
      ]);
      setRepresentatives(repList);
      setCenters(centerList);
      onCentersChanged();
      closeRepDialog();
    } catch (err: unknown) {
      setRepDialogError(getErrorMessage(err, 'No se pudo guardar el representante legal.'));
    } finally {
      setSavingRep(false);
    }
  }

  function requestDeleteRepresentative(rep: LegalRepresentative) {
    setDeleteRepError(null);
    setPendingDeleteRep(rep);
  }

  async function confirmDeleteRepresentative() {
    if (!pendingDeleteRep) return;
    const target = pendingDeleteRep;
    setDeletingRepId(target.id);
    setDeleteRepError(null);
    try {
      await api.deleteRepresentative(target.id);
      const [repList, centerList] = await Promise.all([
        api.listRepresentatives(),
        api.listCenters(),
      ]);
      setRepresentatives(repList);
      setCenters(centerList);
      onCentersChanged();
      setPendingDeleteRep(null);
      toast.success(`Representante ${target.representativeName} eliminado del padrón.`);
    } catch (err: unknown) {
      setDeleteRepError(getErrorMessage(err, 'No se pudo eliminar el representante legal.'));
    } finally {
      setDeletingRepId(null);
    }
  }

  const pendingDeleteRepCenters = pendingDeleteRep
    ? centersByRepId.get(pendingDeleteRep.id) ?? []
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h1 text-foreground">Tablas de mantenimiento</h1>
        <p className="text-sm-pisa text-muted-foreground mt-1">
          Sustituye domicilios de entrega SAP y vincula cada centro operativo con su representante legal titular.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" onDismiss={() => setError(null)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void loadAll()}>
              Reintentar
            </Button>
          </div>
        </Alert>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
        <TabsList aria-label="Secciones de mantenimiento">
          <TabsTrigger value="addresses" id="tab-addresses" className="px-2.5 sm:px-4 text-xs sm:text-sm">
            Direcciones alternas ({addresses.length})
          </TabsTrigger>
          <TabsTrigger value="centers" id="tab-centers" className="px-2.5 sm:px-4 text-xs sm:text-sm">
            {unassignedCenters.length > 0 && <StatusHex tone="warning" size={8} />}
            <span>Centros y representantes ({centers.length})</span>
          </TabsTrigger>
        </TabsList>

        {loading ? (
          <div className="pt-5">
            <Card className="p-6 gap-3" role="status" aria-label="Cargando tablas de mantenimiento">
              <span className="sr-only">Cargando tablas de mantenimiento…</span>
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-3/4" />
            </Card>
          </div>
        ) : (
          <>
            <TabsContent value="addresses" className="pt-5">
              <div className="space-y-4">
                <p className="text-sm-pisa text-muted-foreground">
                  Cuando una entrega de SAP coincida con el ID de cliente, el documento imprimirá la dirección real
                  vigente.
                </p>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <search className="relative w-full sm:flex-1 sm:max-w-md">
                    <Label htmlFor="address-filter" className="sr-only">
                      Buscar por clave SAP, hospital o dirección
                    </Label>
                    <Search
                      className="w-4 h-4 text-muted-foreground pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <Input
                      id="address-filter"
                      name="addressFilter"
                      type="search"
                      sizeVariant="lg"
                      value={addressFilter}
                      onChange={(e) => setAddressFilter(e.target.value)}
                      placeholder="Buscar por clave SAP, hospital o dirección…"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="pl-10"
                    />
                  </search>

                  <Button variant="default" size="lg" onClick={openNewAddress}>
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Nueva dirección
                  </Button>
                </div>

                <TableWrapper labelledBy="addresses-caption">
                  <Table>
                    <TableCaption id="addresses-caption" className="sr-only">
                      Excepciones de direcciones de entrega
                    </TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">ID / Cliente SAP</TableHead>
                        <TableHead scope="col">Hospital / Unidad Médica</TableHead>
                        <TableHead scope="col">Dirección original SAP</TableHead>
                        <TableHead scope="col">Dirección real de entrega (vigente)</TableHead>
                        <TableHead scope="col" className="text-right">
                          Acciones
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAddresses.length === 0 ? (
                        <TableRow className="pisa-table-empty">
                          <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                            {addresses.length === 0
                              ? 'No hay direcciones alternas registradas.'
                              : 'No hay direcciones alternas que coincidan con la búsqueda.'}
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredAddresses.map((addr) => (
                          <TableRow key={addr.id} className="hover:bg-card-header transition-colors">
                            <TableHead
                              scope="row"
                              data-label="ID / Cliente SAP"
                              className="font-mono-code font-semibold whitespace-nowrap"
                            >
                              {addr.sapClientId}
                            </TableHead>
                            <TableCell data-label="Hospital / Unidad Médica" className="font-medium">
                              {addr.hospitalName}
                            </TableCell>
                            <TableCell data-label="Dirección original SAP">
                              {addr.sapAddressRef.trim() ? (
                                <span className="line-through text-muted-foreground">{addr.sapAddressRef}</span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell
                              data-label="Dirección real de entrega (vigente)"
                              className="font-medium text-foreground"
                            >
                              {addr.overrideAddress}
                            </TableCell>
                            <TableCell data-label="Acciones" className="text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openEditAddress(addr)}
                                  aria-label={`Editar ${addr.hospitalName}`}
                                  title={`Editar ${addr.hospitalName}`}
                                  className="hover:text-primary hover:bg-accent"
                                >
                                  <Pencil className="w-4 h-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => requestDeleteAddress(addr)}
                                  aria-label={`Eliminar ${addr.hospitalName}`}
                                  title={`Eliminar ${addr.hospitalName}`}
                                  className="hover:text-destructive hover:bg-destructive-subtle"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </TableWrapper>
              </div>
            </TabsContent>

            <TabsContent value="centers" className="pt-5">
              <div className="space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <p className="text-sm-pisa text-muted-foreground max-w-2xl">
                    Cruza el código de centro recibido desde SAP (ej.{' '}
                    <span className="font-mono-code font-semibold text-foreground">DN16</span>,{' '}
                    <span className="font-mono-code font-semibold text-foreground">1093</span>,{' '}
                    <span className="font-mono-code font-semibold text-foreground">AG01</span>) con el
                    representante legal titular que firmará las cartas de entrega.
                  </p>

                  <Tabs
                    value={centersSubTab}
                    onValueChange={(v) => setCentersSubTab(v as CentersSubTabKey)}
                    className="shrink-0"
                  >
                    <TabsList variant="default" aria-label="Vistas de centros y representantes">
                      <TabsTrigger value="centers" className="min-h-8 px-3 py-1 text-xs sm:text-sm">
                        <Building2 className="size-3.5" aria-hidden="true" />
                        <span>Centros SAP ({centers.length})</span>
                      </TabsTrigger>
                      <TabsTrigger
                        value="representatives"
                        className="min-h-8 px-3 py-1 text-xs sm:text-sm"
                      >
                        <Users className="size-3.5" aria-hidden="true" />
                        <span>Padrón de representantes ({representatives.length})</span>
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>

                {unassignedCenters.length > 0 && (
                  <Alert variant="warning">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {unassignedCenters.length === 1
                          ? 'El centro '
                          : `Los centros `}
                        <strong className="font-mono-code font-semibold">
                          {unassignedCenters.map((c) => c.code).join(', ')}
                        </strong>{' '}
                        {unassignedCenters.length === 1
                          ? 'no tiene representante legal asignado; sus cartas no podrán imprimirse hasta elegir titular.'
                          : 'no tienen representante legal asignado; sus cartas no podrán imprimirse hasta elegir titular.'}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setCentersSubTab('centers');
                          setSocietyFilter((prev) =>
                            prev === '__UNASSIGNED__' ? '__ALL__' : '__UNASSIGNED__',
                          );
                        }}
                      >
                        {societyFilter === '__UNASSIGNED__'
                          ? 'Mostrar todos'
                          : 'Ver solo sin titular'}
                      </Button>
                    </div>
                  </Alert>
                )}

                {centersSubTab === 'centers' ? (
                  <div className="space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
                        <search className="relative w-full sm:flex-1 sm:max-w-md">
                          <Label htmlFor="center-filter" className="sr-only">
                            Buscar por código SAP, nombre, sociedad o representante
                          </Label>
                          <Search
                            className="w-4 h-4 text-muted-foreground pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <Input
                            id="center-filter"
                            name="centerFilter"
                            type="search"
                            sizeVariant="lg"
                            value={centerFilter}
                            onChange={(e) => setCenterFilter(e.target.value)}
                            placeholder="Buscar por código SAP, nombre, sociedad o representante…"
                            autoCapitalize="none"
                            spellCheck={false}
                            className="pl-10"
                          />
                        </search>

                        <div className="w-full sm:w-60">
                          <Label htmlFor="center-society-filter" className="sr-only">
                            Filtrar por sociedad o estado
                          </Label>
                          <Select value={societyFilter} onValueChange={setSocietyFilter}>
                            <SelectTrigger id="center-society-filter" size="lg">
                              <SelectValue placeholder="Todas las sociedades" />
                            </SelectTrigger>
                            <SelectContent position="popper">
                              <SelectItem value="__ALL__">Todas las sociedades</SelectItem>
                              {unassignedCenters.length > 0 && (
                                <SelectItem value="__UNASSIGNED__">
                                  Sin titular asignado ({unassignedCenters.length})
                                </SelectItem>
                              )}
                              {societies.map((soc) => (
                                <SelectItem key={soc} value={soc}>
                                  Sociedad {soc} ({societyCounts.get(soc) ?? 0})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <Button variant="default" size="lg" onClick={openNewCenter} className="shrink-0">
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        Nuevo centro
                      </Button>
                    </div>

                    {centers.length === 0 ? (
                      <Card className="p-8 text-center space-y-3">
                        <Building2 className="w-8 h-8 text-muted-foreground mx-auto" aria-hidden="true" />
                        <p className="text-sm font-semibold text-foreground">
                          No hay centros SAP registrados
                        </p>
                        <p className="text-xs text-muted-foreground max-w-md mx-auto">
                          Registra los códigos de centro SAP (<span className="font-mono-code">WERKS</span>) como{' '}
                          <span className="font-mono-code">DN16</span>,{' '}
                          <span className="font-mono-code">1093</span> o{' '}
                          <span className="font-mono-code">AG01</span> y selecciona su apoderado legal titular.
                        </p>
                        <div>
                          <Button variant="default" size="default" onClick={openNewCenter}>
                            <Plus className="w-4 h-4" aria-hidden="true" />
                            Nuevo centro
                          </Button>
                        </div>
                      </Card>
                    ) : (
                      <TableWrapper labelledBy="centers-caption">
                        <Table>
                          <TableCaption id="centers-caption" className="sr-only">
                            Centros SAP y representante legal asignado
                          </TableCaption>
                          <TableHeader>
                            <TableRow>
                              <TableHead scope="col">Centro SAP</TableHead>
                              <TableHead scope="col">Sociedad / ERP</TableHead>
                              <TableHead scope="col">Representante legal titular</TableHead>
                              <TableHead scope="col">Sello operativo</TableHead>
                              <TableHead scope="col" className="text-right">
                                Acciones
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredCenters.length === 0 ? (
                              <TableRow className="pisa-table-empty">
                                <TableCell colSpan={5} className="text-center py-8 space-y-2">
                                  <p className="text-sm text-muted-foreground">
                                    Ningún centro coincide con los filtros actuales.
                                  </p>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setCenterFilter('');
                                      setSocietyFilter('__ALL__');
                                    }}
                                  >
                                    Limpiar filtros
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ) : (
                              filteredCenters.map((center) => {
                                const assignedRep = center.representativeId
                                  ? repById.get(center.representativeId) ?? null
                                  : null;
                                const isBusy = assigningCenterCode === center.code;

                                return (
                                  <TableRow
                                    key={center.code}
                                    className={cn(
                                      'transition-colors',
                                      !assignedRep
                                        ? 'bg-warning-subtle/25 hover:bg-warning-subtle/40'
                                        : 'hover:bg-card-header',
                                    )}
                                  >
                                    <TableHead scope="row" data-label="Centro SAP">
                                      <div className="flex flex-col">
                                        <span className="font-mono-code font-bold text-foreground">
                                          {center.code}
                                        </span>
                                        <span className="text-xs font-normal text-muted-foreground">
                                          {center.name}
                                        </span>
                                      </div>
                                    </TableHead>
                                    <TableCell data-label="Sociedad / ERP">
                                      <div className="flex flex-col gap-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-semibold text-foreground">
                                            {center.societyName}
                                          </span>
                                          {center.erpSystem && (
                                            <Badge
                                              variant="outline"
                                              className="font-mono-code font-normal text-[11px] px-1.5 py-0"
                                            >
                                              {center.erpSystem}
                                            </Badge>
                                          )}
                                        </div>
                                        {SOCIETY_LEGAL_NAME_BY_CODE.get(
                                          center.societyName.toUpperCase(),
                                        ) && (
                                          <span className="text-xs text-muted-foreground">
                                            {SOCIETY_LEGAL_NAME_BY_CODE.get(
                                              center.societyName.toUpperCase(),
                                            )}
                                          </span>
                                        )}
                                      </div>
                                    </TableCell>
                                    <TableCell data-label="Representante legal titular">
                                      <RepresentativeCombobox
                                        ariaLabel={`Representante legal para centro ${center.code}`}
                                        representatives={representatives}
                                        value={center.representativeId}
                                        disabled={isBusy}
                                        onSelect={(repId) => void handleSelectCenterRep(center, repId)}
                                        onCreateNew={() => openNewRepresentative(center.code)}
                                      />
                                    </TableCell>
                                    <TableCell data-label="Sello operativo" className="whitespace-nowrap">
                                      {!assignedRep ? (
                                        <StatusBadge tone="warning" label="Sin titular" />
                                      ) : assignedRep.sealCode.trim() ? (
                                        <span className="font-mono-code text-xs font-semibold text-foreground">
                                          {assignedRep.sealCode}
                                        </span>
                                      ) : (
                                        <span className="text-muted-foreground">—</span>
                                      )}
                                    </TableCell>
                                    <TableCell data-label="Acciones" className="text-right whitespace-nowrap">
                                      <div className="flex items-center justify-end gap-1.5">
                                        <Button
                                          variant="ghost"
                                          size="icon-sm"
                                          onClick={() => openEditCenter(center)}
                                          aria-label={`Editar centro ${center.code}`}
                                          title={`Editar centro ${center.code}`}
                                          className="hover:text-primary hover:bg-accent"
                                        >
                                          <Pencil className="w-4 h-4" aria-hidden="true" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon-sm"
                                          onClick={() => requestDeleteCenter(center)}
                                          aria-label={`Eliminar centro ${center.code}`}
                                          title={`Eliminar centro ${center.code}`}
                                          className="hover:text-destructive hover:bg-destructive-subtle"
                                        >
                                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                                        </Button>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })
                            )}
                          </TableBody>
                        </Table>
                      </TableWrapper>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <search className="relative w-full sm:flex-1 sm:max-w-md">
                        <Label htmlFor="rep-filter" className="sr-only">
                          Buscar por nombre, cargo, sello o centro
                        </Label>
                        <Search
                          className="w-4 h-4 text-muted-foreground pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <Input
                          id="rep-filter"
                          name="repFilter"
                          type="search"
                          sizeVariant="lg"
                          value={repFilter}
                          onChange={(e) => setRepFilter(e.target.value)}
                          placeholder="Buscar por nombre, cargo, sello o centro…"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="pl-10"
                        />
                      </search>

                      <Button
                        variant="default"
                        size="lg"
                        onClick={() => openNewRepresentative(null)}
                        className="shrink-0"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        Nuevo representante
                      </Button>
                    </div>

                    <TableWrapper labelledBy="reps-caption">
                      <Table>
                        <TableCaption id="reps-caption" className="sr-only">
                          Padrón compartido de representantes legales
                        </TableCaption>
                        <TableHeader>
                          <TableRow>
                            <TableHead scope="col">Apoderado legal</TableHead>
                            <TableHead scope="col">Cargo</TableHead>
                            <TableHead scope="col">Sello operativo</TableHead>
                            <TableHead scope="col">Centros donde firma</TableHead>
                            <TableHead scope="col" className="text-right">
                              Acciones
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {representatives.length === 0 ? (
                            <TableRow className="pisa-table-empty">
                              <TableCell colSpan={5} className="text-center py-8 space-y-3">
                                <p className="text-sm font-semibold text-foreground">
                                  No hay representantes legales registrados
                                </p>
                                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                                  Registra el padrón de apoderados legales para poder cruzarlos con cada centro SAP.
                                </p>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openNewRepresentative(null)}
                                >
                                  <Plus className="w-4 h-4" aria-hidden="true" />
                                  Agregar representante
                                </Button>
                              </TableCell>
                            </TableRow>
                          ) : filteredRepresentatives.length === 0 ? (
                            <TableRow className="pisa-table-empty">
                              <TableCell colSpan={5} className="text-center py-8 space-y-2">
                                <p className="text-sm text-muted-foreground">
                                  Ningún representante coincide con "{repFilter.trim()}".
                                </p>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setRepFilter('')}
                                >
                                  Limpiar búsqueda
                                </Button>
                              </TableCell>
                            </TableRow>
                          ) : (
                            filteredRepresentatives.map((rep) => {
                              const assignedCenters = centersByRepId.get(rep.id) ?? [];
                              return (
                                <TableRow
                                  key={rep.id}
                                  className="hover:bg-card-header transition-colors"
                                >
                                  <TableHead
                                    scope="row"
                                    data-label="Apoderado legal"
                                    className="font-semibold text-foreground whitespace-nowrap"
                                  >
                                    {rep.representativeName}
                                  </TableHead>
                                  <TableCell data-label="Cargo" className="text-muted-foreground">
                                    {rep.roleTitle}
                                  </TableCell>
                                  <TableCell
                                    data-label="Sello operativo"
                                    className="font-mono-code text-xs whitespace-nowrap"
                                  >
                                    {rep.sealCode.trim() ? (
                                      <span className="font-semibold text-foreground">
                                        {rep.sealCode}
                                      </span>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </TableCell>
                                  <TableCell data-label="Centros donde firma">
                                    {assignedCenters.length > 0 ? (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {assignedCenters.map((c) => (
                                          <Badge
                                            key={c.code}
                                            variant="secondary"
                                            title={`${c.code} · ${c.name}`}
                                            className="font-mono-code"
                                          >
                                            {c.code}
                                          </Badge>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">Disponible</span>
                                    )}
                                  </TableCell>
                                  <TableCell data-label="Acciones" className="text-right whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        onClick={() => openEditRepresentative(rep)}
                                        aria-label={`Editar ${rep.representativeName}`}
                                        title={`Editar ${rep.representativeName}`}
                                        className="hover:text-primary hover:bg-accent"
                                      >
                                        <Pencil className="w-4 h-4" aria-hidden="true" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        onClick={() => requestDeleteRepresentative(rep)}
                                        aria-label={`Eliminar ${rep.representativeName}`}
                                        title={`Eliminar ${rep.representativeName}`}
                                        className="hover:text-destructive hover:bg-destructive-subtle"
                                      >
                                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                                      </Button>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </TableWrapper>
                  </div>
                )}
              </div>
            </TabsContent>
          </>
        )}
      </Tabs>

      <AppDialog
        open={addrDialogOpen}
        onClose={closeAddressDialog}
        title={editingAddrId ? 'Editar dirección alterna' : 'Nueva dirección alterna'}
        error={addrDialogError}
        initialFocusRef={addrSapInputRef}
      >
        <form onSubmit={saveAddress} className="space-y-4">
          <div>
            <Label htmlFor="addr-sap-id" className="mb-1.5">
              ID / Cliente SAP <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input
              ref={addrSapInputRef}
              id="addr-sap-id"
              name="sapClientId"
              type="text"
              sizeVariant="lg"
              required
              value={addrForm.sapClientId}
              onChange={(e) => setAddrForm((f) => ({ ...f, sapClientId: e.target.value }))}
              placeholder="Ej. 0001004290"
              autoCapitalize="none"
              spellCheck={false}
              className="font-mono-code"
            />
          </div>

          <div>
            <Label htmlFor="addr-hospital" className="mb-1.5">
              Hospital / Unidad Médica <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input
              id="addr-hospital"
              name="hospitalName"
              type="text"
              sizeVariant="lg"
              required
              value={addrForm.hospitalName}
              onChange={(e) => setAddrForm((f) => ({ ...f, hospitalName: e.target.value }))}
            />
          </div>

          <div>
            <Label htmlFor="addr-sap-ref" className="mb-1.5">
              Dirección original SAP (opcional)
            </Label>
            <Input
              id="addr-sap-ref"
              name="sapAddressRef"
              type="text"
              sizeVariant="lg"
              value={addrForm.sapAddressRef}
              onChange={(e) => setAddrForm((f) => ({ ...f, sapAddressRef: e.target.value }))}
            />
          </div>

          <div>
            <Label htmlFor="addr-override" className="mb-1.5">
              Dirección real de entrega (vigente) <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Textarea
              id="addr-override"
              name="overrideAddress"
              required
              rows={3}
              value={addrForm.overrideAddress}
              onChange={(e) => setAddrForm((f) => ({ ...f, overrideAddress: e.target.value }))}
            />
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" size="lg" onClick={closeAddressDialog} disabled={savingAddr}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="default"
              size="lg"
              disabled={savingAddr}
              aria-busy={savingAddr || undefined}
            >
              {savingAddr ? 'Guardando…' : 'Guardar dirección'}
            </Button>
          </DialogFooter>
        </form>
      </AppDialog>

      <ConfirmDialog
        open={Boolean(pendingDeleteAddr)}
        onClose={() => {
          setPendingDeleteAddr(null);
          setDeleteDialogError(null);
        }}
        onConfirm={confirmDeleteAddress}
        title="¿Eliminar dirección alterna?"
        description={
          pendingDeleteAddr
            ? `Se eliminará la excepción para ${pendingDeleteAddr.hospitalName} (Cliente SAP ${pendingDeleteAddr.sapClientId}). Las entregas futuras usarán la dirección registrada en SAP.`
            : undefined
        }
        confirmLabel={deletingId ? 'Eliminando…' : 'Eliminar dirección'}
        cancelLabel="Cancelar"
        confirmVariant="destructive"
        loading={Boolean(deletingId)}
        error={deleteDialogError}
      />

      <AppDialog
        open={centerDialogOpen}
        onClose={closeCenterDialog}
        title={editingCenterCode ? `Editar centro ${editingCenterCode}` : 'Nuevo centro SAP'}
        error={centerDialogError}
        initialFocusRef={editingCenterCode ? undefined : centerCodeInputRef}
      >
        <form onSubmit={saveCenter} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="center-code" className="mb-1.5">
                Código SAP (WERKS) <span className="text-destructive" aria-hidden="true">*</span>
              </Label>
              <Input
                ref={centerCodeInputRef}
                id="center-code"
                name="code"
                type="text"
                sizeVariant="lg"
                required
                disabled={Boolean(editingCenterCode)}
                value={centerForm.code}
                onChange={(e) =>
                  setCenterForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
                }
                placeholder="Ej. DN16, 1093 o AG01"
                autoCapitalize="characters"
                spellCheck={false}
                className="font-mono-code uppercase"
              />
            </div>

            <div>
              <Label htmlFor="center-erp" className="mb-1.5">
                Entorno SAP (opcional)
              </Label>
              <Select
                value={centerForm.erpSystem || '__NONE__'}
                onValueChange={(v) =>
                  setCenterForm((f) => ({ ...f, erpSystem: v === '__NONE__' ? '' : v }))
                }
              >
                <SelectTrigger id="center-erp" size="lg">
                  <SelectValue placeholder="Sin especificar" />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="__NONE__">Sin especificar</SelectItem>
                  <SelectItem value="ECC">ECC</SelectItem>
                  <SelectItem value="S/4HANA">S/4HANA</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="center-society-combobox" className="mb-1.5">
              Sociedad <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <SocietyCombobox
              id="center-society-combobox"
              options={societyOptions}
              value={centerForm.societyName}
              onSelect={(soc) => setCenterForm((f) => ({ ...f, societyName: soc }))}
            />
          </div>

          <div>
            <Label htmlFor="center-name" className="mb-1.5">
              Nombre del centro / almacén <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input
              id="center-name"
              name="name"
              type="text"
              sizeVariant="lg"
              required
              value={centerForm.name}
              onChange={(e) => setCenterForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ej. Almacén General PiSA Texcoco"
            />
          </div>

          <div>
            <Label htmlFor="center-rep-combobox" className="mb-1.5">
              Representante legal titular (opcional)
            </Label>
            <RepresentativeCombobox
              id="center-rep-combobox"
              ariaLabel="Seleccionar representante legal titular para el centro"
              representatives={representatives}
              value={centerForm.representativeId}
              portaled={false}
              fullWidth
              clearLabel="Dejar sin representante asignado"
              onSelect={(repId) => setCenterForm((f) => ({ ...f, representativeId: repId }))}
            />
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" size="lg" onClick={closeCenterDialog} disabled={savingCenter}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="default"
              size="lg"
              disabled={savingCenter}
              aria-busy={savingCenter || undefined}
            >
              {savingCenter ? 'Guardando…' : 'Guardar centro'}
            </Button>
          </DialogFooter>
        </form>
      </AppDialog>

      <ConfirmDialog
        open={Boolean(pendingDeleteCenter)}
        onClose={() => {
          setPendingDeleteCenter(null);
          setDeleteCenterError(null);
        }}
        onConfirm={confirmDeleteCenter}
        title="¿Eliminar centro SAP?"
        description={
          pendingDeleteCenter
            ? `Se eliminará el centro ${pendingDeleteCenter.code} (${pendingDeleteCenter.name}). El padrón de representantes legales se conservará intacto, pero las entregas de este centro no podrán imprimirse hasta volver a registrarlo.`
            : undefined
        }
        confirmLabel={deletingCenterCode ? 'Eliminando…' : 'Eliminar centro'}
        cancelLabel="Cancelar"
        confirmVariant="destructive"
        loading={Boolean(deletingCenterCode)}
        error={deleteCenterError}
      />

      <ConfirmDialog
        open={Boolean(pendingAssignment)}
        onClose={() => {
          setPendingAssignment(null);
          setAssignmentDialogError(null);
        }}
        onConfirm={confirmCenterAssignment}
        title={
          pendingAssignment?.nextRep
            ? `¿Cambiar representante titular de ${pendingAssignment.center.code}?`
            : `¿Quitar representante titular de ${pendingAssignment?.center.code ?? ''}?`
        }
        description={
          pendingAssignment
            ? pendingAssignment.nextRep
              ? `El centro ${pendingAssignment.center.code} (${pendingAssignment.center.name}) cambiará de ${
                  pendingAssignment.previousRep?.representativeName ?? 'sin titular'
                } a ${pendingAssignment.nextRep.representativeName}.`
              : `El centro ${pendingAssignment.center.code} (${pendingAssignment.center.name}) dejará de tener a ${
                  pendingAssignment.previousRep?.representativeName ?? 'su titular actual'
                } asignado y no podrá imprimir cartas hasta seleccionar otro representante.`
            : undefined
        }
        confirmLabel={
          confirmingAssignment
            ? 'Guardando…'
            : pendingAssignment?.nextRep
              ? 'Sí, cambiar titular'
              : 'Sí, quitar titular'
        }
        cancelLabel="Cancelar"
        confirmVariant={pendingAssignment?.nextRep ? 'primary' : 'destructive'}
        loading={confirmingAssignment}
        error={assignmentDialogError}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteRep)}
        onClose={() => {
          setPendingDeleteRep(null);
          setDeleteRepError(null);
        }}
        onConfirm={confirmDeleteRepresentative}
        title="¿Eliminar representante legal?"
        description={
          pendingDeleteRep
            ? pendingDeleteRepCenters.length > 0
              ? `Se eliminará a ${pendingDeleteRep.representativeName} del padrón. Actualmente es titular en: ${pendingDeleteRepCenters
                  .map((c) => c.code)
                  .join(', ')}. Esos centros quedarán sin representante asignado hasta elegir otro titular.`
              : `Se eliminará a ${pendingDeleteRep.representativeName} del padrón de representantes legales.`
            : undefined
        }
        confirmLabel={deletingRepId ? 'Eliminando…' : 'Sí, eliminar'}
        cancelLabel="Cancelar"
        confirmVariant="destructive"
        loading={Boolean(deletingRepId)}
        error={deleteRepError}
      />

      <AppDialog
        open={repDialogOpen}
        onClose={closeRepDialog}
        title={editingRepId ? 'Editar representante legal' : 'Nuevo representante legal'}
        error={repDialogError}
        initialFocusRef={repNameInputRef}
      >
        <form onSubmit={saveRepresentative} className="space-y-4">
          {targetAssignCenterCode && !editingRepId && (
            <Alert variant="info">
              <span>
                Al guardar, este representante quedará asignado como titular del centro{' '}
                <strong className="font-mono-code font-semibold">{targetAssignCenterCode}</strong>.
              </span>
            </Alert>
          )}

          <div>
            <Label htmlFor="rep-name" className="mb-1.5">
              Nombre del apoderado legal <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input
              ref={repNameInputRef}
              id="rep-name"
              name="representativeName"
              type="text"
              sizeVariant="lg"
              required
              value={repForm.representativeName}
              onChange={(e) =>
                setRepForm((f) => ({ ...f, representativeName: e.target.value }))
              }
              placeholder="Ej. Lic. Valeria Domínguez Cruz"
            />
          </div>

          <div>
            <Label htmlFor="rep-role" className="mb-1.5">
              Cargo <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input
              id="rep-role"
              name="roleTitle"
              type="text"
              sizeVariant="lg"
              required
              value={repForm.roleTitle}
              onChange={(e) => setRepForm((f) => ({ ...f, roleTitle: e.target.value }))}
              placeholder="Ej. Apoderada Legal · PiSA Texcoco"
            />
          </div>

          <div>
            <Label htmlFor="rep-seal" className="mb-1.5">
              Sello operativo (opcional)
            </Label>
            <Input
              id="rep-seal"
              name="sealCode"
              type="text"
              sizeVariant="lg"
              value={repForm.sealCode}
              onChange={(e) => setRepForm((f) => ({ ...f, sealCode: e.target.value }))}
              placeholder="Ej. PISA-LEG-021"
              autoCapitalize="none"
              spellCheck={false}
              className="font-mono-code"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" size="lg" onClick={closeRepDialog} disabled={savingRep}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="default"
              size="lg"
              disabled={savingRep}
              aria-busy={savingRep || undefined}
            >
              {savingRep ? 'Guardando…' : 'Guardar representante'}
            </Button>
          </DialogFooter>
        </form>
      </AppDialog>
    </div>
  );
}
