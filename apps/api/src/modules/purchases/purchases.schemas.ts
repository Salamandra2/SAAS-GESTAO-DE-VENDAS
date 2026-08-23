import { z } from 'zod';

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{7,20}$/, 'Telefone inválido')
  .optional();

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  phone,
  email: z.string().trim().email('Email inválido').max(160).optional(),
  address: z.string().trim().max(240).optional(),
  taxId: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const updateSupplierSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: phone.nullable(),
  email: z.string().trim().email('Email inválido').max(160).nullable().optional(),
  address: z.string().trim().max(240).nullable().optional(),
  taxId: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  active: z.boolean().optional(),
});

export const listSuppliersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(80).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

const purchaseItemInput = z.object({
  ingredientId: z.string().uuid('Insumo inválido'),
  qty: z.number().positive('Quantidade deve ser positiva').max(1_000_000),
  unitCost: z.number().min(0, 'Custo não pode ser negativo').max(100_000_000),
});

export const createPurchaseSchema = z.object({
  supplierId: z.string().uuid('Fornecedor inválido'),
  notes: z.string().trim().max(300).optional(),
  items: z.array(purchaseItemInput).min(1, 'Informe pelo menos um item').max(100),
});

export const updatePurchaseSchema = z.object({
  supplierId: z.string().uuid('Fornecedor inválido').optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  items: z.array(purchaseItemInput).min(1).max(100).optional(),
});

export const listPurchasesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['DRAFT', 'SENT', 'RECEIVED', 'CANCELLED']).optional(),
  supplierId: z.string().uuid().optional(),
});

export type CreateSupplierDto = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierDto = z.infer<typeof updateSupplierSchema>;
export type ListSuppliersQueryDto = z.infer<typeof listSuppliersQuerySchema>;
export type CreatePurchaseDto = z.infer<typeof createPurchaseSchema>;
export type UpdatePurchaseDto = z.infer<typeof updatePurchaseSchema>;
export type ListPurchasesQueryDto = z.infer<typeof listPurchasesQuerySchema>;
