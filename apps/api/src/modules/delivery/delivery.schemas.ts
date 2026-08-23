import { z } from 'zod';

export const createZoneSchema = z
  .object({
    name: z.string().trim().min(1, 'Nome obrigatório').max(80),
    fee: z.number().min(0, 'Taxa não pode ser negativa').max(1_000_000),
    minOrderValue: z.number().min(0).max(100_000_000).nullable().optional(),
    etaMinutes: z.number().int().min(1).max(600).nullable().optional(),
    freeAbove: z.number().min(0).max(100_000_000).nullable().optional(),
    active: z.boolean().default(true),
    position: z.number().int().min(0).max(999).default(0),
  })
  .refine((dto) => dto.freeAbove == null || dto.freeAbove > dto.fee, {
    message: 'freeAbove deve ser maior que a taxa',
    path: ['freeAbove'],
  });

export const updateZoneSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  fee: z.number().min(0).max(1_000_000).optional(),
  minOrderValue: z.number().min(0).max(100_000_000).nullable().optional(),
  etaMinutes: z.number().int().min(1).max(600).nullable().optional(),
  freeAbove: z.number().min(0).max(100_000_000).nullable().optional(),
  active: z.boolean().optional(),
  position: z.number().int().min(0).max(999).optional(),
});

export const assignCourierSchema = z.object({
  courierId: z.string().uuid('Entregador inválido'),
});

export type CreateZoneDto = z.infer<typeof createZoneSchema>;
export type UpdateZoneDto = z.infer<typeof updateZoneSchema>;
export type AssignCourierDto = z.infer<typeof assignCourierSchema>;
