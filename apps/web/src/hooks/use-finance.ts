'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createFinanceCategory,
  createTransaction,
  deleteTransaction,
  fetchFinanceCategories,
  fetchFinanceSummary,
  fetchTransactions,
  markTransactionPaid,
} from '@/lib/api-finance';

export function useFinanceCategories() {
  return useQuery({ queryKey: ['finance-categories'], queryFn: fetchFinanceCategories });
}

export function useFinanceSummary(params: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['finance-summary', params],
    queryFn: () => fetchFinanceSummary(params),
  });
}

export function useTransactions(params: { page?: number; direction?: string; status?: string; from?: string; to?: string }) {
  return useQuery({
    queryKey: ['finance-transactions', params],
    queryFn: () => fetchTransactions(params),
  });
}

function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['finance-transactions'] });
  void queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
  void queryClient.invalidateQueries({ queryKey: ['finance-categories'] });
}

export function useFinanceMutations() {
  const queryClient = useQueryClient();
  return {
    createCategory: useMutation({
      mutationFn: createFinanceCategory,
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['finance-categories'] }),
    }),
    createTransaction: useMutation({
      mutationFn: createTransaction,
      onSuccess: () => invalidate(queryClient),
    }),
    markPaid: useMutation({
      mutationFn: markTransactionPaid,
      onSuccess: () => invalidate(queryClient),
    }),
    removeTransaction: useMutation({
      mutationFn: deleteTransaction,
      onSuccess: () => invalidate(queryClient),
    }),
  };
}
