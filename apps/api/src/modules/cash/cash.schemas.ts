import { z } from 'zod';

export const openSessionSchema = z.object({
  initialAmount: z.number().min(0, 'Valor inicial inválido').max(100_000_000),
  notes: z.string().max(255).optional(),
});

export const closeSessionSchema = z.object({
  countedAmount: z.number().min(0, 'Valor contado inválido').max(100_000_000),
  notes: z.string().max(255).optional(),
});

export const movementSchema = z.object({
  amount: z.number().positive('Valor deve ser maior que zero').max(100_000_000),
  reason: z.string().min(3, 'Informe o motivo').max(200),
  method: z.enum(['CASH', 'PIX', 'TRANSFER']).default('CASH'),
});

export type OpenSessionDto = z.infer<typeof openSessionSchema>;
export type CloseSessionDto = z.infer<typeof closeSessionSchema>;
export type MovementDto = z.infer<typeof movementSchema>;
