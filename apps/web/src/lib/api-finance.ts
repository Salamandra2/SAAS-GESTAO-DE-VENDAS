import { api } from './api-client';

export interface FinanceCategoryDto {
  id: string;
  direction: 'INCOME' | 'EXPENSE';
  name: string;
  active: boolean;
  transactionsCount: number;
}

export interface TransactionDto {
  id: string;
  direction: 'INCOME' | 'EXPENSE';
  description: string;
  amount: number;
  status: 'PENDING' | 'PAID';
  method: string | null;
  dueDate: string | null;
  paidAt: string | null;
  categoryName: string | null;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

export function fetchFinanceCategories(): Promise<FinanceCategoryDto[]> {
  return api('/finance/categories');
}

export function createFinanceCategory(input: { direction: string; name: string }): Promise<{ id: string }> {
  return api('/finance/categories', { method: 'POST', body: JSON.stringify(input) });
}

export interface FinanceSummaryDto {
  incomePaid: number;
  expensePaid: number;
  balance: number;
  pendingIncome: number;
  pendingExpense: number;
  byCategory: { categoryId: string | null; name: string; direction: string; total: number }[];
}

function periodParams(from?: string, to?: string): string {
  const search = new URLSearchParams();
  if (from) search.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) search.set('to', new Date(`${to}T23:59:59`).toISOString());
  return search.toString();
}

export function fetchFinanceSummary(params: { from?: string; to?: string } = {}): Promise<FinanceSummaryDto> {
  return api(`/finance/summary?${periodParams(params.from, params.to)}`);
}

export function fetchTransactions(
  params: { page?: number; direction?: string; status?: string; from?: string; to?: string } = {},
): Promise<Paginated<TransactionDto>> {
  const search = new URLSearchParams(periodParams(params.from, params.to));
  if (params.page) search.set('page', String(params.page));
  if (params.direction) search.set('direction', params.direction);
  if (params.status) search.set('status', params.status);
  return api<Paginated<TransactionDto>>(`/finance/transactions?${search.toString()}`);
}

export interface TransactionInput {
  direction: string;
  categoryId?: string | null;
  description: string;
  amount: number;
  dueDate?: string | null;
  paidAt?: string | null;
  status?: 'PENDING' | 'PAID';
  method?: string | null;
}

export function createTransaction(input: TransactionInput): Promise<{ id: string }> {
  return api('/finance/transactions', { method: 'POST', body: JSON.stringify(input) });
}

export function markTransactionPaid(id: string): Promise<{ id: string }> {
  return api(`/finance/transactions/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'PAID' }) });
}

export function deleteTransaction(id: string): Promise<{ ok: boolean }> {
  return api(`/finance/transactions/${id}`, { method: 'DELETE' });
}
