import { z } from 'zod';

export const createCategorySchema = z.object({
  direction: z.enum(['INCOME', 'EXPENSE']),
  name: z.string().trim().min(1, 'Nome obrigatório').max(80),
});

export const createTransactionSchema = z.object({
  direction: z.enum(['INCOME', 'EXPENSE']),
  categoryId: z.string().uuid('Categoria inválida').optional(),
  description: z.string().trim().min(1, 'Descrição obrigatória').max(200),
  amount: z.number().positive('Valor deve ser positivo').max(100_000_000),
  dueDate: z.coerce.date().optional(),
  paidAt: z.coerce.date().optional(),
  status: z.enum(['PENDING', 'PAID']).default('PENDING'),
  method: z.enum(['CASH', 'CARD_CREDIT', 'CARD_DEBIT', 'PIX', 'TRANSFER']).optional(),
  notes: z.string().max(300).optional(),
});

export const updateTransactionSchema = z.object({
  categoryId: z.string().uuid('Categoria inválida').nullable().optional(),
  description: z.string().trim().min(1).max(200).optional(),
  amount: z.number().positive().max(100_000_000).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  paidAt: z.coerce.date().nullable().optional(),
  status: z.enum(['PENDING', 'PAID']).optional(),
  method: z.enum(['CASH', 'CARD_CREDIT', 'CARD_DEBIT', 'PIX', 'TRANSFER']).nullable().optional(),
  notes: z.string().max(300).nullable().optional(),
});

export const listTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
  direction: z.enum(['INCOME', 'EXPENSE']).optional(),
  status: z.enum(['PENDING', 'PAID']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const summaryQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type CreateCategoryDto = z.infer<typeof createCategorySchema>;
export type CreateTransactionDto = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionDto = z.infer<typeof updateTransactionSchema>;
export type ListTransactionsQueryDto = z.infer<typeof listTransactionsQuerySchema>;
export type SummaryQueryDto = z.infer<typeof summaryQuerySchema>;
