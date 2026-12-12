import type {
  IsssteDistributor,
  MarbeteClientType,
  MarbeteFormatId,
  OplImssVariant,
} from './index';

export function normalizeUpper(value?: string): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export const ALLOWED_MARBETE_FORMATS_BY_CLIENT: Record<
  MarbeteClientType,
  readonly MarbeteFormatId[]
> = {
  ISSSTE: ['issste'],
  BIENESTAR: ['imss_bienestar'],
  OPD: ['opd_colectiva'],
  IMSS: ['opl_imss', 'imss_resto'],
};

export function isFormatAllowedForClient(
  clientType: MarbeteClientType,
  format: MarbeteFormatId,
): boolean {
  return ALLOWED_MARBETE_FORMATS_BY_CLIENT[clientType].includes(format);
}

const BIENESTAR_OPL_SITES = [
  'XALAPA',
  'VILLAHERMOSA',
  'TARIMBARO',
  'LERMA',
  'TOLUCA',
  'AZCAPOTZALCO',
  'LAGOS DE GUADALUPE',
  'CIUDAD VICTORIA',
  'CD VICTORIA',
  'CD. VICTORIA',
  'HUEHUETOCA',
  'QUINTANA ROO',
  'HUEJOTZINGO',
] as const;

const DIRECT_UNIT_MARKERS = [
  'HOSPITAL',
  'UMF',
  'HGZ',
  'HGR',
  'CLINICA',
  'CENTRO DE SALUD',
] as const;

export function isBienestarOplDestination(
  destinationName: string,
  address?: string,
  sapClientId?: string,
): boolean {
  const destAndId = normalizeUpper(`${destinationName} ${sapClientId ?? ''}`);
  if (destAndId.includes('OPL') || destAndId.includes('BIRMEX')) return true;

  const dest = normalizeUpper(destinationName);
  if (DIRECT_UNIT_MARKERS.some((marker) => dest.includes(marker))) return false;

  const combined = normalizeUpper(`${destinationName} ${address ?? ''}`);
  return BIENESTAR_OPL_SITES.some((site) => combined.includes(site));
}

export function supportsRestoBadge(format: MarbeteFormatId, variant?: string): boolean {
  return format === 'imss_bienestar' && variant === 'DIRECTO';
}

export function isOpdCuliacan(destinationName: string, address?: string): boolean {
  return normalizeUpper(`${destinationName} ${address ?? ''}`).includes('CULIACAN');
}

export const ISSSTE_DISTRIBUTORS: Record<
  IsssteDistributor,
  { name: string; addr: string; cityRfc: string }
> = {
  PISA: {
    name: 'LABORATORIOS PISA S.A. DE C.V.',
    addr: 'AV. ESPAÑA No.1840 COL. MODERNA C.P. 44190',
    cityRfc: 'GUADALAJARA, JAL., MEXICO          R.F.C. LPI830527KJ2',
  },
  IARE: {
    name: 'IARE DE OCCIDENTE S.A. DE C.V.',
    addr: 'CALLE ALEJANDRO GRAHAM BELL 105-7 EL PELUCHAN',
    cityRfc: 'C.P. 37119 LEON GUANAJUATO   R.F.C. IOC1906149F0',
  },
  TECNOMED: {
    name: 'DISTRIBUIDOR MEDICO TECNOMED S.A. DE C.V.',
    addr: 'CALLE 15-323 COL. CIUDAD INDUSTRIAL C.P. 97288',
    cityRfc: 'MERIDA YUCATAN          R.F.C. DMT190918N50',
  },
  DIMESA: {
    name: 'DIST. INT. DE MEDIC. EQ. MED., S.A. DE C.V.',
    addr: 'COLON No. 1419 COL. MODERNA C.P. 44190',
    cityRfc: 'GUADALAJARA, JAL., MEXICO   R.F.C. DIM010319S79',
  },
};

export const OPL_OPERATORS: Record<
  OplImssVariant,
  { label: string; address: string; defaultStorage: string }
> = {
  SECO_HUEHUETOCA: {
    label: 'SECO Huehuetoca',
    address:
      'LABORATORIO DE BIOLOGICOS Y REACTIVOS DE MEXICO, S.A. DE C.V. 417724 CARRETERA JOROBAS-TULA KILOMETRO 3.5, HUEHUETOCA, ESTADO DE MEXICO.',
    defaultStorage: 'CONSÉRVESE A NO MÁS DE 30°C',
  },
  SECO_TEXCOCO: {
    label: 'SECO Texcoco',
    address:
      'LABORATORIO DE BIOLOGICOS Y REACTIVOS DE MEXICO, S.A. DE C.V. CALLE REFORMA NO. 301 SAN JOAQUIN COAPANGO, TEXCOCO, ESTADO DE MEXICO, C.P. 56240.',
    defaultStorage: 'CONSÉRVESE A NO MÁS DE 30°C',
  },
  LAGOS_GUADALUPE: {
    label: 'Lagos de Guadalupe',
    address:
      'LABORATORIO DE BIOLOGICOS Y REACTIVOS DE MEXICO, S.A. DE C.V. 901273 CARRET. LAGO DE GUADALUPE NO. 2-E SAN PEDRO BARRIENTOS C.P. 54010, MUNICIPIO TLALNEPANTLA, ESTADO DE MEXICO.',
    defaultStorage: 'CONSÉRVESE A NO MÁS DE 30°C',
  },
  FRIO_TEXCOCO: {
    label: 'FRÍO Texcoco (2-8 °C)',
    address:
      'LABORATORIO DE BIOLOGICOS Y REACTIVOS DE MEXICO, S.A. DE C.V. CALLE TEPANTITLA SIN NUMERO, PUEBLO LA PURIFICACION TEPETITLA, TEXCOCO, ESTADO DE MEXICO, C.P. 56240.',
    defaultStorage: 'Conservese a Temperatura Entre 2-8 °C',
  },
};

const SPANISH_SHORT_MONTHS = [
  'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
  'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC',
];

function parseDateParts(raw?: string): { day: string; month: string; year: string } | null {
  if (!raw) return null;
  const v = raw.trim();
  const dmy = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(v);
  if (dmy) return { day: dmy[1], month: dmy[2], year: dmy[3] };
  const ymd = /^(\d{4})[/-](\d{2})[/-](\d{2})/.exec(v);
  if (ymd) return { day: ymd[3], month: ymd[2], year: ymd[1] };
  const my = /^(\d{2})[/-](\d{4})$/.exec(v);
  if (my) return { day: '01', month: my[1], year: my[2] };
  return null;
}

export function formatIsssteDate(raw?: string, forceDay01 = false): string {
  const p = parseDateParts(raw);
  if (!p) return raw || '—';
  return `${p.year} ${p.month} ${forceDay01 ? '01' : p.day}`;
}

export function buildIsssteCode128(
  batch: string,
  mfgDate: string | undefined,
  expDate: string,
  pieces: number,
  forceDay01 = true,
): string {
  const mfg = parseDateParts(mfgDate);
  const exp = parseDateParts(expDate);
  const mfgStr = mfg ? `${mfg.year}${mfg.month}${mfg.day}` : '00000000';
  const expStr = exp ? `${exp.year}${exp.month}${forceDay01 ? '01' : exp.day}` : '00000000';
  const qtyStr = String(Math.max(0, Math.round(pieces))).padStart(4, '0');
  const cleanBatch = (batch || 'SINLOTE').replace(/\s+/g, '');
  return `${cleanBatch} ${mfgStr}${expStr}${qtyStr}`;
}

export function formatMonthYearShort(raw?: string): string {
  const p = parseDateParts(raw);
  if (!p) return raw || '—';
  const mon = SPANISH_SHORT_MONTHS[Number(p.month) - 1] ?? p.month;
  return `${mon} ${p.year.slice(-2)}`;
}

export function formatDayMonthYearShort(raw?: string): string {
  const p = parseDateParts(raw);
  if (!p) return raw || '—';
  const mon = SPANISH_SHORT_MONTHS[Number(p.month) - 1] ?? p.month;
  return `${p.day}-${mon}-${p.year}`;
}

export function sanitizeCode128(value: string): string {
  const ascii = value.replace(/[^\x20-\x7E]/g, '').trim();
  return ascii || '000000000000';
}
