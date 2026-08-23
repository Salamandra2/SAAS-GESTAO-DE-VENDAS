import { z } from 'zod';

export const tenantSettingsSchema = z.object({
  currency: z.string().length(3).optional(),
  locale: z.string().max(10).optional(),
  timezone: z.string().max(64).optional(),
  stock: z
    .object({
      strictMode: z.boolean().optional(),
    })
    .optional(),
  cash: z
    .object({
      policy: z.enum(['PER_OPERATOR', 'PER_TERMINAL']).optional(),
    })
    .optional(),
  delivery: z
    .object({
      freeAbove: z.number().nonnegative().nullable().optional(),
    })
    .optional(),
  receipt: z
    .object({
      footer: z.string().max(200).optional(),
    })
    .optional(),
  theme: z
    .object({
      primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    })
    .optional(),
});

export const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  address: z.string().trim().max(255).optional(),
  settings: tenantSettingsSchema.optional(),
});

export type UpdateTenantDto = z.infer<typeof updateTenantSchema>;
