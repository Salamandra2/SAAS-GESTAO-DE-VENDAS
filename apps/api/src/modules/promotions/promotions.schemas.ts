import { z } from 'zod';

const daysHoursSchema = z.object({
  days: z.array(z.number().int().min(0).max(6)).min(1),
  start: z.string().regex(/^\d{2}:\d{2}$/, 'Hora no formato HH:mm'),
  end: z.string().regex(/^\d{2}:\d{2}$/, 'Hora no formato HH:mm'),
});

const basePromotionFields = {
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  type: z.enum(['PERCENT', 'FIXED', 'FREE_PRODUCT', 'HAPPY_HOUR']),
  value: z.number().positive('Valor deve ser positivo').max(100_000_000).optional(),
  scope: z.enum(['ALL', 'CATEGORY', 'PRODUCT']).default('ALL'),
  scopeCategoryId: z.string().uuid('Categoria inválida').optional(),
  scopeProductId: z.string().uuid('Produto inválido').optional(),
  freeProductId: z.string().uuid('Produto inválido').optional(),
  startsAt: z.coerce.date().default(() => new Date()),
  endsAt: z.coerce.date().optional(),
  daysHours: daysHoursSchema.optional(),
  minOrderValue: z.number().min(0).max(100_000_000).optional(),
  usageLimit: z.number().int().min(1).max(1_000_000).optional(),
  active: z.boolean().default(true),
};

function refinePromotion(dto: {
  type: string;
  value?: number;
  scope?: string;
  scopeCategoryId?: string;
  scopeProductId?: string;
  freeProductId?: string;
  startsAt?: Date;
  endsAt?: Date;
}): { check: boolean; message: string; path: string }[] {
  return [
    {
      check:
        !['PERCENT', 'FIXED', 'HAPPY_HOUR'].includes(dto.type) || dto.value !== undefined,
      message: 'Informe o valor da promoção',
      path: 'value',
    },
    {
      check: !(dto.type === 'PERCENT' && dto.value !== undefined && dto.value > 100),
      message: 'Percentual não pode exceder 100',
      path: 'value',
    },
    {
      check: dto.scope !== 'CATEGORY' || !!dto.scopeCategoryId,
      message: 'Escolha a categoria do escopo',
      path: 'scopeCategoryId',
    },
    {
      check: dto.scope !== 'PRODUCT' || !!dto.scopeProductId,
      message: 'Escolha o produto do escopo',
      path: 'scopeProductId',
    },
    {
      check: dto.type !== 'FREE_PRODUCT' || !!dto.freeProductId,
      message: 'Escolha o produto gratuito',
      path: 'freeProductId',
    },
    {
      check: !(dto.endsAt && dto.startsAt && dto.endsAt <= dto.startsAt),
      message: 'endsAt deve ser depois de startsAt',
      path: 'endsAt',
    },
  ];
}

export const createPromotionSchema = z.object(basePromotionFields).superRefine((dto, ctx) => {
  for (const issue of refinePromotion(dto)) {
    if (!issue.check) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue.message, path: [issue.path] });
    }
  }
});

export const updatePromotionSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    type: z.enum(['PERCENT', 'FIXED', 'FREE_PRODUCT', 'HAPPY_HOUR']).optional(),
    value: z.number().positive().max(100_000_000).nullable().optional(),
    scope: z.enum(['ALL', 'CATEGORY', 'PRODUCT']).optional(),
    scopeCategoryId: z.string().uuid().nullable().optional(),
    scopeProductId: z.string().uuid().nullable().optional(),
    freeProductId: z.string().uuid().nullable().optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    daysHours: daysHoursSchema.nullable().optional(),
    minOrderValue: z.number().min(0).max(100_000_000).nullable().optional(),
    usageLimit: z.number().int().min(1).max(1_000_000).nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (dto) => dto.value === undefined || dto.value === null || dto.type !== 'PERCENT' || dto.value <= 100,
    { message: 'Percentual não pode exceder 100', path: ['value'] },
  );

export const createCouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, 'Código curto demais')
      .max(30)
      .transform((code) => code.toUpperCase()),
    maxUses: z.number().int().min(1).max(1_000_000).optional(),
    perCustomerLimit: z.number().int().min(1).max(100).optional(),
    expiresAt: z.coerce.date().optional(),
  });

export const updateCouponSchema = z.object({
  active: z.boolean().optional(),
  maxUses: z.number().int().min(1).max(1_000_000).nullable().optional(),
  perCustomerLimit: z.number().int().min(1).max(100).nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
});

export const listPromotionsQuerySchema = z.object({
  activeOnly: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type CreatePromotionDto = z.infer<typeof createPromotionSchema>;
export type UpdatePromotionDto = z.infer<typeof updatePromotionSchema>;
export type CreateCouponDto = z.infer<typeof createCouponSchema>;
export type UpdateCouponDto = z.infer<typeof updateCouponSchema>;
export type ListPromotionsQueryDto = z.infer<typeof listPromotionsQuerySchema>;

export interface DaysHoursWindow {
  days: number[];
  start: string;
  end: string;
}
