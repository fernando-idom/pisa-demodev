import { z } from 'zod';

export const ALLOWED_PLANT_CODE = 'PISA_TEXCOCO';
export const ALLOWED_PLANT_LABEL = 'PiSA Texcoco';
export const DEFAULT_CENTER_CODE = 'DN16';

export const LegalRepresentativeSchema = z.object({
  id: z.string(),
  representativeName: z.string().trim().min(1, 'Nombre del apoderado requerido').max(140),
  roleTitle: z.string().trim().min(1, 'Cargo requerido').max(140),
  sealCode: z.string().trim().max(64).default(''),
  updatedAt: z.string(),
});
export type LegalRepresentative = z.infer<typeof LegalRepresentativeSchema>;

export const UpsertLegalRepresentativeSchema = LegalRepresentativeSchema.omit({
  id: true,
  updatedAt: true,
});
export type UpsertLegalRepresentative = z.infer<typeof UpsertLegalRepresentativeSchema>;

export const SapCenterSchema = z.object({
  code: z.string().trim().min(1, 'Código de centro SAP requerido').max(16),
  name: z.string().trim().min(1, 'Nombre del centro requerido').max(120),
  societyName: z.string().trim().min(1, 'Sociedad requerida').max(120),
  erpSystem: z.string().trim().max(24).default(''),
  representativeId: z.string().trim().min(1).nullable().default(null),
  updatedAt: z.string(),
});
export type SapCenter = z.infer<typeof SapCenterSchema>;

export const UpsertSapCenterSchema = SapCenterSchema.omit({ updatedAt: true });
export type UpsertSapCenter = z.infer<typeof UpsertSapCenterSchema>;

export const UpdateSapCenterSchema = z.object({
  name: z.string().trim().min(1, 'Nombre del centro requerido').max(120),
  societyName: z.string().trim().min(1, 'Sociedad requerida').max(120),
  erpSystem: z.string().trim().max(24).default(''),
  representativeId: z.string().trim().min(1).nullable().optional(),
});
export type UpdateSapCenter = z.infer<typeof UpdateSapCenterSchema>;

export const AssignCenterRepresentativeSchema = z.object({
  representativeId: z.string().trim().min(1).nullable(),
});
export type AssignCenterRepresentative = z.infer<typeof AssignCenterRepresentativeSchema>;

export const ClientTypeSchema = z.enum(['IMSS', 'BIENESTAR']);
export type ClientType = z.infer<typeof ClientTypeSchema>;

export const DocumentTemplateIdSchema = z.enum([
  'imss_cartas_entrega',
  'bienestar_cartas_entrega',
]);
export type DocumentTemplateId = z.infer<typeof DocumentTemplateIdSchema>;

export const DocumentDescriptorSchema = z.object({
  id: DocumentTemplateIdSchema,
  name: z.string(),
  shortLabel: z.string(),
  description: z.string(),
  version: z.string(),
});
export type DocumentDescriptor = z.infer<typeof DocumentDescriptorSchema>;

export const DeliveryItemSchema = z.object({
  lineNumber: z.string(),
  materialCode: z.string(),
  description: z.string(),
  batch: z.string(),
  manufactureDate: z.string().optional(),
  expiryDate: z.string(),
  quantity: z.number().nonnegative(),
  unit: z.string(),
  sanitaryReg: z.string().optional(),
  storageCondition: z.string().optional(),
  manufacturer: z.string().optional(),
  barcodeEan: z.string().optional(),
});
export type DeliveryItem = z.infer<typeof DeliveryItemSchema>;

export const NormalizedDeliverySchema = z.object({
  deliveryNumber: z.string().min(1),
  orderNumber: z.string(),
  orderReference: z.string().optional(),
  contractNumber: z.string(),
  supplyOrder: z.string().optional(),
  remissionNumber: z.string().optional(),
  clues: z.string().optional(),
  plantCode: z.string(),
  plantName: z.string(),
  societyName: z.string(),
  clientType: ClientTypeSchema,
  clientName: z.string(),
  sapClientId: z.string(),
  destinationName: z.string(),
  sapAddress: z.string(),
  effectiveAddress: z.string(),
  hasAlternateAddress: z.boolean(),
  deliveryDate: z.string(),
  items: z.array(DeliveryItemSchema).min(1),
  availableDocuments: z.array(DocumentDescriptorSchema),
});
export type NormalizedDelivery = z.infer<typeof NormalizedDeliverySchema>;

export const DeliveryNumberSchema = z
  .string()
  .trim()
  .min(1, 'Número de entrega requerido')
  .max(32, 'Número de entrega demasiado largo')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Número de entrega inválido');

export const BatchLookupRequestSchema = z.object({
  deliveryNumbers: z.array(DeliveryNumberSchema).min(1).max(50),
});
export type BatchLookupRequest = z.infer<typeof BatchLookupRequestSchema>;

export interface BatchLookupResponse {
  found: NormalizedDelivery[];
  errors: Array<{ deliveryNumber: string; code: string; message: string }>;
}

export const AlternateAddressSchema = z.object({
  id: z.string(),
  sapClientId: z.string().trim().min(1, 'Clave de cliente SAP requerida'),
  hospitalName: z.string().trim().min(1, 'Nombre del hospital o unidad requerido'),
  sapAddressRef: z.string().trim().default(''),
  overrideAddress: z.string().trim().min(1, 'Dirección real de entrega requerida'),
  updatedAt: z.string(),
});
export type AlternateAddress = z.infer<typeof AlternateAddressSchema>;

export const UpsertAlternateAddressSchema = AlternateAddressSchema.omit({
  id: true,
  updatedAt: true,
});
export type UpsertAlternateAddress = z.infer<typeof UpsertAlternateAddressSchema>;

export const LoginRequestSchema = z.object({
  username: z.string().trim().min(1, 'Usuario requerido').max(128, 'Usuario demasiado largo'),
  password: z.string().min(1, 'Contraseña requerida').max(128, 'Contraseña demasiado larga'),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export interface AuthUser {
  id: string;
  username: string;
  name: string;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export const PrintBatchRequestSchema = z.object({
  deliveryNumbers: z.array(DeliveryNumberSchema).min(1).max(50),
});
export type PrintBatchRequest = z.infer<typeof PrintBatchRequestSchema>;

export const PrintSingleRequestSchema = z.object({
  deliveryNumber: DeliveryNumberSchema,
  templateId: DocumentTemplateIdSchema,
});
export type PrintSingleRequest = z.infer<typeof PrintSingleRequestSchema>;

export const UpdateDeliveryRemissionSchema = z.object({
  remissionNumber: z.string().trim().min(1, 'Captura la orden de remisión').max(64),
});
export type UpdateDeliveryRemission = z.infer<typeof UpdateDeliveryRemissionSchema>;

export interface HealthResponse {
  status: 'ok';
  database: 'postgres' | 'sqlite';
  sapProvider: 'mock' | 'http';
  plant: string;
}

export interface PrintLogEntry {
  id: string;
  userId: string;
  username: string;
  userName: string;
  deliveryNumbers: string[];
  clientTypes: string[];
  templatesUsed: string[];
  pdfSha256: string;
  status: string;
  createdAt: string;
}

export const MarbeteFormatIdSchema = z.enum([
  'issste',
  'imss_bienestar',
  'imss_resto',
  'opl_imss',
  'opd_colectiva',
]);
export type MarbeteFormatId = z.infer<typeof MarbeteFormatIdSchema>;

export const IsssteDistributorSchema = z.enum(['PISA', 'IARE', 'TECNOMED', 'DIMESA']);
export type IsssteDistributor = z.infer<typeof IsssteDistributorSchema>;

export const OplImssVariantSchema = z.enum([
  'SECO_HUEHUETOCA',
  'SECO_TEXCOCO',
  'LAGOS_GUADALUPE',
  'FRIO_TEXCOCO',
]);
export type OplImssVariant = z.infer<typeof OplImssVariantSchema>;

export const ImssRestoStyleSchema = z.enum(['LOTE_BARCODE', 'MEMBRETE_PISA']);
export type ImssRestoStyle = z.infer<typeof ImssRestoStyleSchema>;

export const BienestarDeliveryModeSchema = z.enum(['OPL', 'DIRECTO']);
export type BienestarDeliveryMode = z.infer<typeof BienestarDeliveryModeSchema>;

export const MarbeteClientTypeSchema = z.enum(['IMSS', 'BIENESTAR', 'ISSSTE', 'OPD']);
export type MarbeteClientType = z.infer<typeof MarbeteClientTypeSchema>;

export interface MarbeteDelivery {
  deliveryNumber: string;
  orderNumber: string;
  orderReference?: string;
  contractNumber: string;
  supplyOrder?: string;
  remissionNumber?: string;
  clues?: string;
  plantCode: string;
  plantName: string;
  societyName: string;
  clientType: MarbeteClientType;
  clientName: string;
  sapClientId: string;
  destinationName: string;
  sapAddress: string;
  effectiveAddress: string;
  hasAlternateAddress: boolean;
  deliveryDate: string;
  items: DeliveryItem[];
  suggestedFormat: MarbeteFormatId;
}

export const PrintMarbeteItemSchema = z.object({
  lineNumber: z.string().trim().min(1),
  copies: z.number().int().min(1, 'Mínimo 1 copia').max(200, 'Máximo 200 copias por partida'),
  piecesPerLabel: z.number().positive('Las piezas deben ser mayores a 0'),
  isResto: z.boolean().optional(),
  expiryDay01: z.boolean().optional(),
  sanitaryReg: z.string().trim().max(80).optional(),
  storageCondition: z.string().trim().max(180).optional(),
  manufacturer: z.string().trim().max(220).optional(),
  barcodeEan: z.string().trim().max(32).optional(),
});
export type PrintMarbeteItem = z.infer<typeof PrintMarbeteItemSchema>;

export const PrintMarbetesRequestSchema = z.object({
  deliveryNumber: DeliveryNumberSchema,
  format: MarbeteFormatIdSchema,
  variant: z.string().trim().max(40).optional(),
  remissionNumber: z.string().trim().max(64).optional(),
  supplyOrder: z.string().trim().max(100).optional(),
  items: z.array(PrintMarbeteItemSchema).min(1, 'Selecciona al menos una partida').max(50),
});
export type PrintMarbetesRequest = z.infer<typeof PrintMarbetesRequestSchema>;

import * as marbetes from './marbetes';

export const ISSSTE_DISTRIBUTORS = marbetes.ISSSTE_DISTRIBUTORS;
export const OPL_OPERATORS = marbetes.OPL_OPERATORS;
export const buildIsssteCode128 = marbetes.buildIsssteCode128;
export const formatDayMonthYearShort = marbetes.formatDayMonthYearShort;
export const formatIsssteDate = marbetes.formatIsssteDate;
export const ALLOWED_MARBETE_FORMATS_BY_CLIENT = marbetes.ALLOWED_MARBETE_FORMATS_BY_CLIENT;
export const isFormatAllowedForClient = marbetes.isFormatAllowedForClient;
export const isBienestarOplDestination = marbetes.isBienestarOplDestination;
export const supportsRestoBadge = marbetes.supportsRestoBadge;
export const isOpdCuliacan = marbetes.isOpdCuliacan;
export const formatMonthYearShort = marbetes.formatMonthYearShort;
export const sanitizeCode128 = marbetes.sanitizeCode128;
export const normalizeUpper = marbetes.normalizeUpper;
