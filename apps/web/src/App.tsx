import { useCallback, useEffect, useRef, useState, type CSSProperties, type SetStateAction } from 'react';
import { LogOut, Printer, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import type {
  AuthUser,
  HealthResponse,
  NormalizedDelivery,
  ShiftRepresentative,
} from '@pisa/shared';
import { PisaHexMark } from './components/PisaLogo';
import { Avatar, AvatarFallback } from './components/ui/avatar';
import { Button } from './components/ui/button';
import { Separator } from './components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from './components/ui/sidebar';
import { Skeleton } from './components/ui/skeleton';
import { StatusBadge, StatusHex } from './components/ui/status-hex';
import { api, ApiError, getStoredToken, registerUnauthorizedHandler, setStoredToken, TOKEN_KEY } from './lib/api';
import { LoginPage } from './pages/LoginPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { PrintDeliveryPage } from './pages/PrintDeliveryPage';

type Section = 'print' | 'maintenance';
type HealthStatus = 'loading' | 'ok' | 'offline';

const QUEUE_KEY = 'pisa_queue_numbers';
const SELECTED_KEY = 'pisa_selected_numbers';
const PRINTED_KEY = 'pisa_printed_numbers';
const RECENT_KEY = 'pisa_recent_deliveries';
const SESSION_EXPIRED_MSG = 'Tu sesión expiró. Inicia sesión de nuevo para continuar.';

function readSessionList(key: string): string[] {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeSessionList(key: string, values: string[]): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

function clearSessionQueue(): void {
  try {
    sessionStorage.removeItem(QUEUE_KEY);
    sessionStorage.removeItem(SELECTED_KEY);
    sessionStorage.removeItem(PRINTED_KEY);
    sessionStorage.removeItem(RECENT_KEY);
  } catch {
    // Ignore storage errors
  }
}

interface AppSidebarProps {
  section: Section;
  onSelectSection: (section: Section) => void;
  user: AuthUser;
  userInitials: string;
  onLogout: () => void;
}

function AppSidebar({
  section,
  onSelectSection,
  user,
  userInitials,
  onLogout,
}: AppSidebarProps) {
  const { setOpenMobile } = useSidebar();

  function handleNavigate(next: Section) {
    onSelectSection(next);
    setOpenMobile(false);
  }

  return (
    <Sidebar data-surface="dark" collapsible="offcanvas">
      <SidebarHeader className="border-b border-sidebar-border p-4">
        <div className="flex items-center gap-3">
          <PisaHexMark size={28} onDark />
          <div className="min-w-0">
            <p className="font-bold text-sm leading-tight">Gestor de documentos</p>
            <p className="text-xs text-sidebar-muted">PiSA Texcoco</p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="p-2">
        <SidebarGroup className="p-1">
          <SidebarGroupContent>
            <SidebarMenu aria-label="Navegación principal" className="gap-1.5">
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={section === 'print'}
                  aria-current={section === 'print' ? 'page' : undefined}
                  onClick={() => handleNavigate('print')}
                  className="h-auto min-h-11 px-3 py-2 text-sm font-medium text-sidebar-muted hover:bg-sidebar-accent/75 hover:text-sidebar-accent-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:ring-1 data-[active=true]:ring-white/20 [&>span:last-child]:whitespace-normal [&>span:last-child]:leading-snug"
                >
                  <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Imprimir entrega</span>
                </SidebarMenuButton>
              </SidebarMenuItem>

              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={section === 'maintenance'}
                  aria-current={section === 'maintenance' ? 'page' : undefined}
                  onClick={() => handleNavigate('maintenance')}
                  className="h-auto min-h-11 px-3 py-2 text-sm font-medium text-sidebar-muted hover:bg-sidebar-accent/75 hover:text-sidebar-accent-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:ring-1 data-[active=true]:ring-white/20 [&>span:last-child]:whitespace-normal [&>span:last-child]:leading-snug"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Tablas de mantenimiento</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="size-9 shrink-0 ring-1 ring-white/20">
              <AvatarFallback className="bg-sidebar-active text-sidebar-foreground text-xs font-bold">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug break-words">{user.name}</p>
              <p className="text-xs font-mono-code text-sidebar-muted truncate">{user.username}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onLogout}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="shrink-0 text-sidebar-muted hover:bg-sidebar-accent/75 hover:text-sidebar-foreground"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [healthStatus, setHealthStatus] = useState<HealthStatus>('loading');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [activeShift, setActiveShift] = useState<ShiftRepresentative | null>(null);
  const [section, setSection] = useState<Section>('print');
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const [deliveries, setDeliveries] = useState<NormalizedDelivery[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(readSessionList(SELECTED_KEY)));
  const [printedNumbers, setPrintedNumbers] = useState<Set<string>>(
    () => new Set(readSessionList(PRINTED_KEY)),
  );
  const [recentDeliveries, setRecentDeliveries] = useState<string[]>(() => readSessionList(RECENT_KEY));

  // Keep sessionStorage queued numbers intact until login re-hydration completes or user edits queue
  const queueHydratedRef = useRef(false);
  const deliveriesRef = useRef<NormalizedDelivery[]>(deliveries);

  useEffect(() => {
    deliveriesRef.current = deliveries;
  }, [deliveries]);

  const isMockMode = healthStatus === 'ok' && health?.sapProvider === 'mock';

  const refreshHealth = useCallback(async () => {
    setHealthStatus('loading');
    try {
      const data = await api.health();
      setHealth(data);
      setHealthStatus('ok');
    } catch {
      setHealth(null);
      setHealthStatus('offline');
    }
  }, []);

  const resetClientSession = useCallback((message: string | null) => {
    queueHydratedRef.current = false;
    clearSessionQueue();
    setUser(null);
    setActiveShift(null);
    setSessionMessage(message);
    setDeliveries([]);
    setSelected(new Set());
    setPrintedNumbers(new Set());
    setRecentDeliveries([]);
  }, []);

  useEffect(() => {
    void refreshHealth();

    registerUnauthorizedHandler(() => {
      resetClientSession(SESSION_EXPIRED_MSG);
    });

    let syncSeq = 0;
    // Sync logout or account switches performed in another same-origin tab.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== TOKEN_KEY && e.key !== null) return;
      const seq = ++syncSeq;
      resetClientSession(null);
      if (!e.newValue) {
        setCheckingSession(false);
        return;
      }
      setCheckingSession(true);
      api
        .me()
        .then((u) => {
          if (syncSeq === seq) setUser(u);
        })
        .catch((err) => {
          if (syncSeq === seq && !(err instanceof ApiError && err.status === 401)) {
            resetClientSession(null);
          }
        })
        .finally(() => {
          if (syncSeq === seq) setCheckingSession(false);
        });
    };
    window.addEventListener('storage', onStorage);

    const cleanup = () => {
      syncSeq += 1;
      window.removeEventListener('storage', onStorage);
      registerUnauthorizedHandler(null);
    };

    if (!getStoredToken()) {
      resetClientSession(null);
      setCheckingSession(false);
      return cleanup;
    }

    const initSeq = ++syncSeq;
    api
      .me()
      .then((u) => {
        if (syncSeq === initSeq) setUser(u);
      })
      .catch((err) => {
        if (syncSeq !== initSeq) return;
        setStoredToken(null);
        if (!(err instanceof ApiError && err.status === 401)) {
          resetClientSession(null);
        }
      })
      .finally(() => {
        if (syncSeq === initSeq) setCheckingSession(false);
      });

    return cleanup;
  }, [refreshHealth, resetClientSession]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    api
      .listShifts()
      .then((list) => {
        if (!cancelled) {
          setActiveShift(list.find((s) => s.isActive) ?? list[0] ?? null);
        }
      })
      .catch(() => {});

    const savedNumbers = readSessionList(QUEUE_KEY);
    if (deliveriesRef.current.length === 0 && savedNumbers.length > 0) {
      api
        .lookupDeliveries(savedNumbers)
        .then((res) => {
          if (cancelled) return;
          const foundNumbers = new Set(res.found.map((d) => d.deliveryNumber));
          let hasSavedSelection = false;
          try {
            hasSavedSelection = sessionStorage.getItem(SELECTED_KEY) !== null;
          } catch {
            hasSavedSelection = false;
          }
          const savedSelected = readSessionList(SELECTED_KEY).filter((num) => foundNumbers.has(num));

          setDeliveries(res.found);
          setSelected(hasSavedSelection ? new Set(savedSelected) : foundNumbers);
          queueHydratedRef.current = true;
        })
        .catch(() => {
          if (!cancelled) {
            toast.error('No se pudieron restaurar las entregas en cola.');
          }
        });
    } else {
      queueHydratedRef.current = true;
    }

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user || !queueHydratedRef.current) return;
    writeSessionList(
      QUEUE_KEY,
      deliveries.map((d) => d.deliveryNumber),
    );
  }, [user, deliveries]);

  useEffect(() => {
    if (!user || !queueHydratedRef.current) return;
    writeSessionList(SELECTED_KEY, Array.from(selected));
  }, [user, selected]);

  useEffect(() => {
    if (!user || !queueHydratedRef.current) return;
    writeSessionList(PRINTED_KEY, Array.from(printedNumbers));
  }, [user, printedNumbers]);

  useEffect(() => {
    if (!user) return;
    writeSessionList(RECENT_KEY, recentDeliveries);
  }, [user, recentDeliveries]);

  useEffect(() => {
    if (checkingSession) return;
    if (!user) {
      document.title = 'Iniciar sesión · PiSA Texcoco';
    } else if (section === 'print') {
      document.title = 'Imprimir entrega · PiSA Texcoco';
    } else {
      document.title = 'Tablas de mantenimiento · PiSA Texcoco';
    }
  }, [checkingSession, user, section]);

  const handleSetDeliveries = useCallback((action: SetStateAction<NormalizedDelivery[]>) => {
    queueHydratedRef.current = true;
    setDeliveries(action);
  }, []);

  const handleMarkPrinted = useCallback((deliveryNumbers: string | string[]) => {
    const list = Array.isArray(deliveryNumbers) ? deliveryNumbers : [deliveryNumbers];
    setPrintedNumbers((prev) => {
      const next = new Set(prev);
      for (const num of list) next.add(num);
      return next;
    });
  }, []);

  const handleAddRecent = useCallback((deliveryNumbers: string | string[]) => {
    const incoming = (Array.isArray(deliveryNumbers) ? deliveryNumbers : [deliveryNumbers])
      .map((s) => s.trim())
      .filter(Boolean);
    if (incoming.length === 0) return;

    setRecentDeliveries((prev) => {
      const unique: string[] = [];
      for (const num of [...incoming, ...prev]) {
        if (!unique.includes(num)) unique.push(num);
        if (unique.length >= 10) break;
      }
      return unique;
    });
  }, []);

  const handleAddressesChanged = useCallback(async () => {
    const currentNumbers = deliveriesRef.current.map((d) => d.deliveryNumber);
    if (currentNumbers.length === 0) return;

    try {
      const res = await api.lookupDeliveries(currentNumbers);
      if (res.found.length === 0) return;
      const byNum = new Map(res.found.map((d) => [d.deliveryNumber, d]));
      setDeliveries((prev) => prev.map((d) => byNum.get(d.deliveryNumber) ?? d));
    } catch {
      // Silent background refresh
    }
  }, []);

  function handleLogin(loggedInUser: AuthUser) {
    setSessionMessage(null);
    setUser(loggedInUser);
  }

  function handleLogout() {
    setStoredToken(null);
    resetClientSession(null);
  }

  if (checkingSession) {
    return (
      <div
        role="status"
        aria-label="Verificando sesión"
        className="min-h-screen flex flex-col md:flex-row bg-background"
      >
        <span className="sr-only">Verificando sesión…</span>
        <div className="md:w-[228px] shrink-0 bg-sidebar p-4 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-7 w-7 rounded-md bg-sidebar-active" />
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-3.5 w-28 bg-sidebar-active" />
              <Skeleton className="h-3 w-20 bg-sidebar-active" />
            </div>
          </div>
          <div className="hidden md:block space-y-2 pt-4">
            <Skeleton className="h-11 w-full rounded-lg bg-sidebar-active" />
            <Skeleton className="h-11 w-full rounded-lg bg-sidebar-active" />
          </div>
        </div>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="bg-card border-b border-border px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
            <div className="space-y-2">
              <Skeleton className="h-8 w-56" />
              <Skeleton className="h-4 w-80 max-w-full" />
            </div>
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLogin={handleLogin}
        isMockMode={isMockMode}
        sessionMessage={sessionMessage}
      />
    );
  }

  const userInitials = getUserInitials(user.name);

  return (
    <SidebarProvider style={{ '--sidebar-width': '14.25rem' } as CSSProperties}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-sidebar-foreground focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>

      <AppSidebar
        section={section}
        onSelectSection={setSection}
        user={user}
        userInitials={userInitials}
        onLogout={handleLogout}
      />

      {/* Contenido principal */}
      <SidebarInset className="bg-background min-w-0">
        <header className="bg-card border-b border-border px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5" aria-live="polite">
            <SidebarTrigger className="-ml-1 h-11 w-11 text-muted-foreground hover:text-foreground" />
            <Separator orientation="vertical" className="h-5" />
            <span className="md:hidden inline-flex items-center gap-1.5 font-semibold text-sm text-foreground">
              <PisaHexMark size={18} />
              <span>PiSA Texcoco</span>
            </span>
            {healthStatus === 'loading' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <StatusHex tone="inactive" size={10} />
                <span>Verificando SAP…</span>
              </span>
            )}
            {healthStatus === 'ok' && health?.sapProvider === 'http' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <StatusHex tone="success" size={10} />
                <span>SAP conectado</span>
              </span>
            )}
            {healthStatus === 'ok' && health?.sapProvider === 'mock' && (
              <StatusBadge tone="warning" label="Modo de prueba" />
            )}
            {healthStatus === 'offline' && (
              <div className="inline-flex items-center gap-2">
                <StatusBadge tone="destructive" label="Sin conexión" />
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => void refreshHealth()}
                  className="min-h-10 px-2.5 text-xs font-semibold"
                >
                  Reintentar
                </Button>
              </div>
            )}
          </div>

          {activeShift && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{activeShift.label}</span>
              <span>({activeShift.schedule})</span>
              <span aria-hidden="true" className="text-border">·</span>
              <span>
                Firma:{' '}
                <strong className="font-semibold text-foreground">
                  {activeShift.representativeName}
                </strong>
              </span>
            </p>
          )}
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {section === 'print' ? (
            <PrintDeliveryPage
              deliveries={deliveries}
              setDeliveries={handleSetDeliveries}
              selected={selected}
              setSelected={setSelected}
              printedNumbers={printedNumbers}
              onMarkPrinted={handleMarkPrinted}
              recentDeliveries={recentDeliveries}
              onAddRecent={handleAddRecent}
              isMockMode={isMockMode}
              activeShift={activeShift}
              healthStatus={healthStatus}
              onRetryHealth={refreshHealth}
            />
          ) : (
            <MaintenancePage
              onShiftChanged={setActiveShift}
              onAddressesChanged={handleAddressesChanged}
            />
          )}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
