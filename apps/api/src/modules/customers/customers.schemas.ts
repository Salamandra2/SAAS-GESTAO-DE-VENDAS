import { z } from 'zod';

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  phone: z.string().trim().min(7, 'Telefone inválido').max(20),
  email: z.string().trim().email('Email inválido').max(120).optional().or(z.literal('')),
  notes: z.string().max(300).optional(),
});

export const updateCustomerSchema = createCustomerSchema.partial();

export const listCustomersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

const addressBaseSchema = z.object({
  label: z.string().trim().max(60).optional(),
  street: z.string().trim().min(1, 'Rua obrigatória').max(200),
  number: z.string().trim().max(20).optional(),
  complement: z.string().trim().max(120).optional(),
  district: z.string().trim().max(120).optional(),
  reference: z.string().trim().max(200).optional(),
  deliveryZoneId: z.string().uuid('Zona inválida').nullable().optional(),
  isDefault: z.boolean().default(false),
});

export const createAddressSchema = addressBaseSchema;
export const updateAddressSchema = z.object({
  label: z.string().trim().max(60).nullable().optional(),
  street: z.string().trim().min(1).max(200).optional(),
  number: z.string().trim().max(20).nullable().optional(),
  complement: z.string().trim().max(120).nullable().optional(),
  district: z.string().trim().max(120).nullable().optional(),
  reference: z.string().trim().max(200).nullable().optional(),
  deliveryZoneId: z.string().uuid('Zona inválida').nullable().optional(),
  isDefault: z.boolean().optional(),
});

const zoneBaseSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(80),
  fee: z.number().min(0, 'Taxa não pode ser negativa').max(1_000_000),
  minOrderValue: z.number().min(0).max(100_000_000).nullable().optional(),
  etaMinutes: z.number().int().min(1).max(600).nullable().optional(),
  freeAbove: z.number().min(0).max(100_000_000).nullable().optional(),
  active: z.boolean().default(true),
  position: z.number().int().min(0).max(999).default(0),
});

export const createZoneSchema = zoneBaseSchema.refine(
  (dto) => !dto.freeAbove || dto.freeAbove > dto.fee,
  { message: 'freeAbove deve ser maior que a taxa', path: ['freeAbove'] },
);

export const updateZoneSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  fee: z.number().min(0).max(1_000_000).optional(),
  minOrderValue: z.number().min(0).max(100_000_000).nullable().optional(),
  etaMinutes: z.number().int().min(1).max(600).nullable().optional(),
  freeAbove: z.number().min(0).max(100_000_000).nullable().optional(),
  active: z.boolean().optional(),
  position: z.number().int().min(0).max(999).optional(),
});

export type CreateCustomerDto = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerDto = z.infer<typeof updateCustomerSchema>;
export type ListCustomersQueryDto = z.infer<typeof listCustomersQuerySchema>;
export type CreateAddressDto = z.infer<typeof createAddressSchema>;
export type UpdateAddressDto = z.infer<typeof updateAddressSchema>;
export type CreateZoneDto = z.infer<typeof createZoneSchema>;
export type UpdateZoneDto = z.infer<typeof updateZoneSchema>;
