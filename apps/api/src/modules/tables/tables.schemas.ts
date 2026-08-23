import { z } from 'zod';

export const createTableSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório').max(50),
  seats: z.number().int().min(1).max(30).default(4),
  position: z.number().int().min(0).max(999).optional(),
});

export const updateTableSchema = z.object({
  name: z.string().min(1).max(50).optional(),
  seats: z.number().int().min(1).max(30).optional(),
  position: z.number().int().min(0).max(999).optional(),
  status: z.enum(['FREE', 'OCCUPIED', 'RESERVED', 'AWAITING_PAYMENT']).optional(),
});

export const transferTableSchema = z.object({
  targetTableId: z.string().uuid('Mesa de destino inválida'),
});

export const mergeTablesSchema = z.object({
  sourceTableId: z.string().uuid('Mesa de origem inválida'),
});

export type CreateTableDto = z.infer<typeof createTableSchema>;
export type UpdateTableDto = z.infer<typeof updateTableSchema>;
export type TransferTableDto = z.infer<typeof transferTableSchema>;
export type MergeTablesDto = z.infer<typeof mergeTablesSchema>;

export const OPEN_ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] as const;
