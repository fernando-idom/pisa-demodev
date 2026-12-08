import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
  AlternateAddress,
  ShiftCode,
  ShiftRepresentative,
  UpdateShiftRepresentative,
  UpsertAlternateAddress,
} from '@pisa/shared';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Textarea } from '../components/ui/textarea';
import { api } from '../lib/api';
import { cn } from '../lib/utils';

export interface MaintenancePageProps {
  onShiftChanged: (activeShift: ShiftRepresentative) => void;
  onAddressesChanged: () => void;
}

type TabKey = 'addresses' | 'shifts';

const EMPTY_ADDRESS: UpsertAlternateAddress = {
  sapClientId: '',
  hospitalName: '',
  sapAddressRef: '',
  overrideAddress: '',
};

const EMPTY_SHIFT: UpdateShiftRepresentative = {
  label: '',
  schedule: '',
  representativeName: '',
  roleTitle: '',
  notaryPower: '',
  sealCode: '',
};

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function MaintenancePage({ onShiftChanged, onAddressesChanged }: MaintenancePageProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('addresses');
  const [addresses, setAddresses] = useState<AlternateAddress[]>([]);
  const [shifts, setShifts] = useState<ShiftRepresentative[]>([]);
  const [addressFilter, setAddressFilter] = useState('');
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

  // ConfirmDialog state: Shift activation
  const [pendingActivateShift, setPendingActivateShift] = useState<ShiftRepresentative | null>(null);
  const [activatingShiftCode, setActivatingShiftCode] = useState<ShiftCode | null>(null);
  const [activateDialogError, setActivateDialogError] = useState<string | null>(null);

  // Dialog state: Shift Representative edit
  const shiftRepInputRef = useRef<HTMLInputElement>(null);
  const [editingShiftCode, setEditingShiftCode] = useState<ShiftCode | null>(null);
  const [shiftForm, setShiftForm] = useState<UpdateShiftRepresentative>(EMPTY_SHIFT);
  const [savingShift, setSavingShift] = useState(false);
  const [shiftDialogError, setShiftDialogError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [addrData, shiftData] = await Promise.all([api.listAddresses(), api.listShifts()]);
      setAddresses(addrData);
      setShifts(shiftData);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Error al cargar tablas de mantenimiento.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const normalizedFilter = addressFilter.trim().toLowerCase();
  const filteredAddresses = normalizedFilter
    ? addresses.filter(
        (addr) =>
          addr.sapClientId.toLowerCase().includes(normalizedFilter) ||
          addr.hospitalName.toLowerCase().includes(normalizedFilter) ||
          addr.overrideAddress.toLowerCase().includes(normalizedFilter),
      )
    : addresses;

  const activeShift = shifts.find((s) => s.isActive) ?? null;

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

  async function saveAddress(e: FormEvent) {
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

  function requestActivateShift(shift: ShiftRepresentative) {
    setActivateDialogError(null);
    setPendingActivateShift(shift);
  }

  async function confirmActivateShift() {
    if (!pendingActivateShift) return;
    const target = pendingActivateShift;
    setActivatingShiftCode(target.shiftCode);
    setActivateDialogError(null);
    try {
      const activated = await api.activateShift(target.shiftCode);
      setShifts((prev) =>
        prev.map((s) => (s.shiftCode === activated.shiftCode ? activated : { ...s, isActive: false })),
      );
      onShiftChanged(activated);
      setPendingActivateShift(null);
      toast.success(`Turno activo cambiado a ${activated.label} (${activated.representativeName})`);
    } catch (err: unknown) {
      setActivateDialogError(getErrorMessage(err, 'No se pudo activar el turno.'));
    } finally {
      setActivatingShiftCode(null);
    }
  }

  function openEditShift(shift: ShiftRepresentative) {
    setEditingShiftCode(shift.shiftCode);
    setShiftForm({
      label: shift.label,
      schedule: shift.schedule,
      representativeName: shift.representativeName,
      roleTitle: shift.roleTitle,
      notaryPower: shift.notaryPower,
      sealCode: shift.sealCode,
    });
    setShiftDialogError(null);
  }

  function closeShiftDialog() {
    setEditingShiftCode(null);
    setShiftDialogError(null);
  }

  async function saveShift(e: FormEvent) {
    e.preventDefault();
    if (!editingShiftCode) return;

    const payload: UpdateShiftRepresentative = {
      label: shiftForm.label.trim(),
      schedule: shiftForm.schedule.trim(),
      representativeName: shiftForm.representativeName.trim(),
      roleTitle: shiftForm.roleTitle.trim(),
      notaryPower: shiftForm.notaryPower.trim(),
      sealCode: shiftForm.sealCode.trim(),
    };

    if (!payload.label || !payload.schedule || !payload.representativeName || !payload.roleTitle) {
      setShiftDialogError('Completa el nombre del turno, horario, apoderado legal y cargo.');
      return;
    }

    setSavingShift(true);
    setShiftDialogError(null);
    try {
      const updated = await api.updateShift(editingShiftCode, payload);
      setShifts((prev) => prev.map((s) => (s.shiftCode === updated.shiftCode ? updated : s)));
      if (updated.isActive) onShiftChanged(updated);
      closeShiftDialog();
      toast.success(`Representante de ${updated.label} actualizado.`);
    } catch (err: unknown) {
      setShiftDialogError(getErrorMessage(err, 'No se pudo actualizar el representante.'));
    } finally {
      setSavingShift(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h1 text-foreground">Tablas de mantenimiento</h1>
        <p className="text-sm-pisa text-muted-foreground mt-1">
          Sustituye domicilios de entrega SAP y define el representante legal por turno activo (PiSA Texcoco).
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

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList ariaLabel="Secciones de mantenimiento">
          <TabsTrigger value="addresses" id="tab-addresses" panelId="panel-addresses">
            Direcciones alternas ({addresses.length})
          </TabsTrigger>
          <TabsTrigger value="shifts" id="tab-shifts" panelId="panel-shifts">
            Representantes por turno ({shifts.length})
          </TabsTrigger>
        </TabsList>

        {loading ? (
          <div className="pt-5">
            <Card className="p-6 space-y-3" role="status" aria-label="Cargando tablas de mantenimiento">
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
            <TabsContent value="addresses" id="panel-addresses" labelledBy="tab-addresses" className="pt-5">
              <div className="space-y-4">
                <p className="text-sm-pisa text-muted-foreground">
                  Cuando una entrega de SAP coincida con el ID de cliente, el documento imprimirá la dirección real
                  vigente.
                </p>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <search className="relative w-full sm:flex-1 sm:max-w-md">
                    <label htmlFor="address-filter" className="sr-only">
                      Buscar por clave SAP, hospital o dirección
                    </label>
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
                    <caption id="addresses-caption" className="sr-only">
                      Excepciones de direcciones de entrega
                    </caption>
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

            <TabsContent value="shifts" id="panel-shifts" labelledBy="tab-shifts" className="pt-5">
              <div className="space-y-4">
                <p className="text-sm-pisa text-muted-foreground">
                  Selecciona el turno en curso. El nombre, cargo y poder notarial del apoderado activo se inyectan
                  automáticamente en todos los documentos emitidos.
                </p>

                <div className="grid md:grid-cols-3 gap-5">
                  {shifts.map((shift) => (
                    <Card
                      key={shift.shiftCode}
                      className={cn(
                        'p-5 flex flex-col justify-between gap-4 transition-colors',
                        shift.isActive && 'border-2 border-primary shadow-sm',
                      )}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="text-h3 uppercase tracking-wide text-primary">{shift.label}</h2>
                            <p className="text-xs font-mono-code text-muted-foreground mt-0.5">{shift.schedule}</p>
                          </div>
                          <StatusBadge
                            tone={shift.isActive ? 'success' : 'inactive'}
                            label={shift.isActive ? 'Activo ahora' : 'Inactivo'}
                          />
                        </div>

                        <div className="pt-3 border-t border-border">
                          <p className="text-xs uppercase tracking-wide text-muted-foreground">Apoderado legal</p>
                          <p className="font-bold text-base text-foreground mt-0.5">{shift.representativeName}</p>
                          <p className="text-sm-pisa text-muted-foreground mt-0.5">{shift.roleTitle}</p>
                        </div>

                        {(shift.notaryPower || shift.sealCode) && (
                          <div className="text-xs text-muted-foreground space-y-1">
                            {shift.notaryPower && <p>{shift.notaryPower}</p>}
                            {shift.sealCode && (
                              <p className="font-mono-code text-primary font-semibold">Sello: {shift.sealCode}</p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-3 border-t border-border">
                        {!shift.isActive && (
                          <Button
                            variant="default"
                            size="lg"
                            onClick={() => requestActivateShift(shift)}
                            className="flex-1"
                          >
                            Activar turno
                            <span className="sr-only"> ({shift.label})</span>
                          </Button>
                        )}
                        <Button variant="outline" size="lg" onClick={() => openEditShift(shift)}>
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                          Editar
                          <span className="sr-only"> {shift.label}</span>
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>
          </>
        )}
      </Tabs>

      <Dialog
        open={addrDialogOpen}
        onClose={closeAddressDialog}
        title={editingAddrId ? 'Editar dirección alterna' : 'Nueva dirección alterna'}
        error={addrDialogError}
        initialFocusRef={addrSapInputRef}
      >
        <form onSubmit={saveAddress} className="space-y-4">
          <div>
            <label htmlFor="addr-sap-id" className="block text-sm font-medium text-foreground mb-1.5">
              ID / Cliente SAP <span className="text-destructive" aria-hidden="true">*</span>
            </label>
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
            <label htmlFor="addr-hospital" className="block text-sm font-medium text-foreground mb-1.5">
              Hospital / Unidad Médica <span className="text-destructive" aria-hidden="true">*</span>
            </label>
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
            <label htmlFor="addr-sap-ref" className="block text-sm font-medium text-foreground mb-1.5">
              Dirección original SAP (opcional)
            </label>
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
            <label htmlFor="addr-override" className="block text-sm font-medium text-foreground mb-1.5">
              Dirección real de entrega (vigente) <span className="text-destructive" aria-hidden="true">*</span>
            </label>
            <Textarea
              id="addr-override"
              name="overrideAddress"
              required
              rows={3}
              value={addrForm.overrideAddress}
              onChange={(e) => setAddrForm((f) => ({ ...f, overrideAddress: e.target.value }))}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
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
          </div>
        </form>
      </Dialog>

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

      <ConfirmDialog
        open={Boolean(pendingActivateShift)}
        onClose={() => {
          setPendingActivateShift(null);
          setActivateDialogError(null);
        }}
        onConfirm={confirmActivateShift}
        title="¿Cambiar representante legal activo?"
        description={
          pendingActivateShift
            ? `El apoderado activo para todas las impresiones posteriores en PiSA Texcoco cambiará de ${
                activeShift?.representativeName ?? 'actual'
              } a ${pendingActivateShift.representativeName} (${pendingActivateShift.label}).`
            : undefined
        }
        confirmLabel={activatingShiftCode ? 'Activando…' : 'Sí, activar turno'}
        cancelLabel="Cancelar"
        confirmVariant="primary"
        loading={Boolean(activatingShiftCode)}
        error={activateDialogError}
      />

      <Dialog
        open={Boolean(editingShiftCode)}
        onClose={closeShiftDialog}
        title={shiftForm.label ? `Editar ${shiftForm.label}` : 'Editar representante'}
        error={shiftDialogError}
        initialFocusRef={shiftRepInputRef}
      >
        <form onSubmit={saveShift} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="shift-label" className="block text-sm font-medium text-foreground mb-1.5">
                Nombre del turno <span className="text-destructive" aria-hidden="true">*</span>
              </label>
              <Input
                id="shift-label"
                name="label"
                type="text"
                sizeVariant="lg"
                required
                value={shiftForm.label}
                onChange={(e) => setShiftForm((f) => ({ ...f, label: e.target.value }))}
              />
            </div>

            <div>
              <label htmlFor="shift-schedule" className="block text-sm font-medium text-foreground mb-1.5">
                Horario <span className="text-destructive" aria-hidden="true">*</span>
              </label>
              <Input
                id="shift-schedule"
                name="schedule"
                type="text"
                sizeVariant="lg"
                required
                value={shiftForm.schedule}
                onChange={(e) => setShiftForm((f) => ({ ...f, schedule: e.target.value }))}
                className="font-mono-code"
              />
            </div>
          </div>

          <div>
            <label htmlFor="shift-rep-name" className="block text-sm font-medium text-foreground mb-1.5">
              Nombre del apoderado legal <span className="text-destructive" aria-hidden="true">*</span>
            </label>
            <Input
              ref={shiftRepInputRef}
              id="shift-rep-name"
              name="representativeName"
              type="text"
              sizeVariant="lg"
              required
              value={shiftForm.representativeName}
              onChange={(e) => setShiftForm((f) => ({ ...f, representativeName: e.target.value }))}
            />
          </div>

          <div>
            <label htmlFor="shift-role" className="block text-sm font-medium text-foreground mb-1.5">
              Cargo <span className="text-destructive" aria-hidden="true">*</span>
            </label>
            <Input
              id="shift-role"
              name="roleTitle"
              type="text"
              sizeVariant="lg"
              required
              value={shiftForm.roleTitle}
              onChange={(e) => setShiftForm((f) => ({ ...f, roleTitle: e.target.value }))}
            />
          </div>

          <div>
            <label htmlFor="shift-power" className="block text-sm font-medium text-foreground mb-1.5">
              Poder notarial (opcional)
            </label>
            <Input
              id="shift-power"
              name="notaryPower"
              type="text"
              sizeVariant="lg"
              value={shiftForm.notaryPower}
              onChange={(e) => setShiftForm((f) => ({ ...f, notaryPower: e.target.value }))}
            />
          </div>

          <div>
            <label htmlFor="shift-seal" className="block text-sm font-medium text-foreground mb-1.5">
              Sello operativo (opcional)
            </label>
            <Input
              id="shift-seal"
              name="sealCode"
              type="text"
              sizeVariant="lg"
              value={shiftForm.sealCode}
              onChange={(e) => setShiftForm((f) => ({ ...f, sealCode: e.target.value }))}
              autoCapitalize="none"
              spellCheck={false}
              className="font-mono-code"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="lg" onClick={closeShiftDialog} disabled={savingShift}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="default"
              size="lg"
              disabled={savingShift}
              aria-busy={savingShift || undefined}
            >
              {savingShift ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
