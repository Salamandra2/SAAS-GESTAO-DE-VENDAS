import { z } from 'zod';

export const INVENTORY_KINDS = ['INGREDIENT', 'PRODUCT', 'PACKAGE', 'MATERIAL'] as const;
export const UNITS = ['UN', 'KG', 'G', 'L', 'ML', 'BOX', 'PACK'] as const;
export const MANUAL_MOVEMENT_TYPES = ['IN', 'OUT', 'ADJUSTMENT', 'LOSS'] as const;

const inventoryItemBaseSchema = z.object({
  kind: z.enum(INVENTORY_KINDS).default('INGREDIENT'),
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  sku: z.string().trim().max(40).optional(),
  unit: z.enum(UNITS).default('UN'),
  minQty: z.number().min(0).max(1_000_000).nullable().optional(),
  maxQty: z.number().min(0).max(1_000_000).nullable().optional(),
  unitCost: z.number().min(0).max(100_000_000).nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  perishable: z.boolean().default(false),
  shelfLifeDays: z.number().int().min(1).max(3650).nullable().optional(),
  notes: z.string().max(300).optional(),
});

export const createInventoryItemSchema = inventoryItemBaseSchema
  .extend({
    currentQty: z.number().min(-1_000_000).max(1_000_000).default(0),
  })
  .refine(
    (dto) =>
      dto.maxQty === null ||
      dto.maxQty === undefined ||
      dto.minQty === null ||
      dto.minQty === undefined ||
      dto.maxQty >= dto.minQty,
    {
      message: 'Quantidade máxima deve ser maior ou igual à mínima',
      path: ['maxQty'],
    },
  );

export const updateInventoryItemSchema = inventoryItemBaseSchema.partial();

export const listInventoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(120).optional(),
  kind: z.enum(INVENTORY_KINDS).optional(),
});

export const movementSchema = z.object({
  type: z.enum(MANUAL_MOVEMENT_TYPES),
  qty: z.number().positive('Quantidade deve ser maior que zero').max(1_000_000).optional(),
  countedQty: z.number().min(0).max(1_000_000).optional(),
  unitCost: z.number().min(0).max(100_000_000).optional(),
  reason: z.string().trim().min(3, 'Informe o motivo').max(200).optional(),
}).refine(
  (dto) => (dto.type === 'ADJUSTMENT' ? dto.countedQty !== undefined : dto.qty !== undefined),
  { message: 'Ajuste exige quantidade contada; outros tipos exigem quantidade', path: ['qty'] },
).refine(
  (dto) => (dto.type === 'ADJUSTMENT' ? !!dto.reason : true),
  { message: 'Ajuste exige motivo', path: ['reason'] },
);

export const listMovementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
  itemId: z.string().uuid().optional(),
});

export type CreateInventoryItemDto = z.infer<typeof createInventoryItemSchema>;
export type UpdateInventoryItemDto = z.infer<typeof updateInventoryItemSchema>;
export type ListInventoryQueryDto = z.infer<typeof listInventoryQuerySchema>;
export type MovementDto = z.infer<typeof movementSchema>;
export type ListMovementsQueryDto = z.infer<typeof listMovementsQuerySchema>;
