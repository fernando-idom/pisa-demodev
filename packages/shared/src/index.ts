import { z } from 'zod';

export const ALLOWED_PLANT_CODE = 'PISA_TEXCOCO';
export const ALLOWED_PLANT_LABEL = 'PiSA Texcoco';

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

export const BatchLookupRequestSchema = z.object({
  deliveryNumbers: z.array(z.string().trim().min(1)).min(1).max(50),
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

export const ShiftCodeSchema = z.enum(['MATUTINO', 'VESPERTINO', 'NOCTURNO']);
export type ShiftCode = z.infer<typeof ShiftCodeSchema>;

export const ShiftRepresentativeSchema = z.object({
  shiftCode: ShiftCodeSchema,
  label: z.string(),
  schedule: z.string(),
  representativeName: z.string().trim().min(1, 'Nombre del apoderado requerido'),
  roleTitle: z.string().trim().min(1, 'Cargo requerido'),
  notaryPower: z.string().trim().default(''),
  sealCode: z.string().trim().default(''),
  isActive: z.boolean(),
  updatedAt: z.string(),
});
export type ShiftRepresentative = z.infer<typeof ShiftRepresentativeSchema>;

export const UpdateShiftRepresentativeSchema = ShiftRepresentativeSchema.omit({
  shiftCode: true,
  isActive: true,
  updatedAt: true,
});
export type UpdateShiftRepresentative = z.infer<typeof UpdateShiftRepresentativeSchema>;

export const LoginRequestSchema = z.object({
  username: z.string().trim().min(1, 'Usuario requerido'),
  password: z.string().min(1, 'Contraseña requerida'),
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
  deliveryNumbers: z.array(z.string().trim().min(1)).min(1).max(50),
});
export type PrintBatchRequest = z.infer<typeof PrintBatchRequestSchema>;

export const PrintSingleRequestSchema = z.object({
  deliveryNumber: z.string().trim().min(1),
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
