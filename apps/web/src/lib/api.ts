import type {
  AlternateAddress,
  AuthUser,
  BatchLookupResponse,
  DocumentTemplateId,
  HealthResponse,
  LegalRepresentative,
  LoginResponse,
  MarbeteDelivery,
  NormalizedDelivery,
  PrintMarbetesRequest,
  SapCenter,
  UpdateSapCenter,
  UpsertAlternateAddress,
  UpsertLegalRepresentative,
  UpsertSapCenter,
} from '@pisa/shared';

export const AUTH_SYNC_KEY = 'pisa_auth_sync';
const LEGACY_TOKEN_KEY = 'pisa_print_token';

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export function clearLegacyStoredToken(): void {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function notifyAuthSync(event: 'login' | 'logout'): void {
  try {
    localStorage.setItem(AUTH_SYNC_KEY, `${event}:${Date.now()}`);
  } catch {
    // Ignore storage access errors
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface PdfResponse {
  blob: Blob;
  filename: string;
  sha256: string;
  totalDocuments: number;
}

export interface TriggerPrintResult {
  printed: boolean;
  fallbackUrl?: string;
}

async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor. Verifica la red e intenta de nuevo.');
  }
}

function handleUnauthorized(url: string, status: number, skipUnauthorizedHandler = false): void {
  if (status === 401 && !url.endsWith('/auth/login') && !skipUnauthorizedHandler) {
    unauthorizedHandler?.();
  }
}

async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  options?: { skipUnauthorizedHandler?: boolean },
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await safeFetch(url, { ...init, headers });
  if (!res.ok) {
    handleUnauthorized(url, res.status, options?.skipUnauthorizedHandler);
    let msg = `Error HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = Array.isArray(data.message) ? data.message[0] : data.message || msg;
    } catch {
      // keep fallback message
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

async function requestPdf(url: string, body: unknown): Promise<PdfResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  const res = await safeFetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    handleUnauthorized(url, res.status);
    let msg = `Error al generar PDF (${res.status})`;
    try {
      const data = await res.json();
      msg = Array.isArray(data.message) ? data.message[0] : data.message || msg;
    } catch {
      // keep fallback
    }
    throw new ApiError(res.status, msg);
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const sha256 = res.headers.get('X-Pdf-Sha256') || '';
  const totalDocuments = Number(res.headers.get('X-Total-Documents') || 1);

  return {
    blob: await res.blob(),
    filename: match?.[1] || 'documento_pisa.pdf',
    sha256,
    totalDocuments: Number.isFinite(totalDocuments) && totalDocuments > 0 ? totalDocuments : 1,
  };
}

export function downloadPdfBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function triggerPdfPrint(blob: Blob): Promise<TriggerPrintResult> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.title = 'Impresión de documento';
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let settled = false;
    let cleaned = false;

    const cleanup = (revokeDelayMs = 0) => {
      if (cleaned) return;
      cleaned = true;
      iframe.remove();
      if (revokeDelayMs > 0) {
        setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
      } else {
        URL.revokeObjectURL(url);
      }
    };

    const failWithFallback = () => {
      if (settled) return;
      settled = true;
      iframe.remove();
      cleaned = true;
      // Mantener el ObjectURL vivo brevemente para el enlace manual de respaldo
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
      resolve({ printed: false, fallbackUrl: url });
    };

    const fallbackTimer = setTimeout(() => {
      if (!settled) failWithFallback();
    }, 15_000);

    iframe.onerror = () => {
      clearTimeout(fallbackTimer);
      failWithFallback();
    };

    iframe.onload = () => {
      clearTimeout(fallbackTimer);
      if (settled) return;
      try {
        const win = iframe.contentWindow;
        if (!win) {
          failWithFallback();
          return;
        }
        const onAfterPrint = () => {
          win.removeEventListener('afterprint', onAfterPrint);
          cleanup(1_000);
        };
        win.addEventListener('afterprint', onAfterPrint);
        win.focus();
        win.print();
        settled = true;
        setTimeout(() => cleanup(0), 60_000);
        resolve({ printed: true });
      } catch {
        failWithFallback();
      }
    };

    iframe.src = url;
    document.body.appendChild(iframe);
  });
}

export const api = {
  health: () => requestJson<HealthResponse>('/health'),
  login: (username: string, password: string) =>
    requestJson<LoginResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () =>
    requestJson<{ ok: boolean }>(
      '/api/v1/auth/logout',
      { method: 'POST' },
      { skipUnauthorizedHandler: true },
    ),
  me: (options?: { silentAuth?: boolean }) =>
    requestJson<AuthUser>(
      '/api/v1/auth/me',
      {},
      { skipUnauthorizedHandler: options?.silentAuth },
    ),

  lookupDeliveries: (deliveryNumbers: string[]) =>
    requestJson<BatchLookupResponse>('/api/v1/deliveries/lookup', {
      method: 'POST',
      body: JSON.stringify({ deliveryNumbers }),
    }),
  saveDeliveryRemission: (deliveryNumber: string, remissionNumber: string) =>
    requestJson<NormalizedDelivery>(
      `/api/v1/deliveries/${encodeURIComponent(deliveryNumber)}/remission`,
      {
        method: 'PUT',
        body: JSON.stringify({ remissionNumber }),
      },
    ),
  deleteDeliveryRemission: (deliveryNumber: string) =>
    requestJson<NormalizedDelivery>(
      `/api/v1/deliveries/${encodeURIComponent(deliveryNumber)}/remission`,
      {
        method: 'DELETE',
      },
    ),

  printBatch: (deliveryNumbers: string[]) =>
    requestPdf('/api/v1/print/batch', { deliveryNumbers }),
  printSingle: (deliveryNumber: string, templateId: DocumentTemplateId) =>
    requestPdf('/api/v1/print/single', { deliveryNumber, templateId }),

  getMarbeteDelivery: (deliveryNumber: string) =>
    requestJson<MarbeteDelivery>(
      `/api/v1/deliveries/${encodeURIComponent(deliveryNumber)}/marbete`,
    ),
  printMarbetes: (payload: PrintMarbetesRequest) =>
    requestPdf('/api/v1/print/marbetes', payload),

  listAddresses: () => requestJson<AlternateAddress[]>('/api/v1/maintenance/addresses'),
  createAddress: (data: UpsertAlternateAddress) =>
    requestJson<AlternateAddress>('/api/v1/maintenance/addresses', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateAddress: (id: string, data: UpsertAlternateAddress) =>
    requestJson<AlternateAddress>(`/api/v1/maintenance/addresses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteAddress: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/v1/maintenance/addresses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listCenters: () => requestJson<SapCenter[]>('/api/v1/maintenance/centers'),
  createCenter: (data: UpsertSapCenter) =>
    requestJson<SapCenter>('/api/v1/maintenance/centers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCenter: (code: string, data: UpdateSapCenter) =>
    requestJson<SapCenter>(`/api/v1/maintenance/centers/${encodeURIComponent(code)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  assignCenterRepresentative: (code: string, representativeId: string | null) =>
    requestJson<SapCenter>(
      `/api/v1/maintenance/centers/${encodeURIComponent(code)}/representative`,
      {
        method: 'PUT',
        body: JSON.stringify({ representativeId }),
      },
    ),
  deleteCenter: (code: string) =>
    requestJson<{ deleted: boolean }>(`/api/v1/maintenance/centers/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    }),

  listRepresentatives: () =>
    requestJson<LegalRepresentative[]>('/api/v1/maintenance/representatives'),
  createRepresentative: (data: UpsertLegalRepresentative) =>
    requestJson<LegalRepresentative>('/api/v1/maintenance/representatives', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateRepresentative: (id: string, data: UpsertLegalRepresentative) =>
    requestJson<LegalRepresentative>(`/api/v1/maintenance/representatives/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteRepresentative: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/v1/maintenance/representatives/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};
