'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addCashMovement,
  closeCashSession,
  fetchCurrentCashSession,
  openCashSession,
  type CashSession,
} from '@/lib/api-pos';

export function useCurrentCashSession() {
  return useQuery<CashSession | null>({
    queryKey: ['cash', 'current'],
    queryFn: async () => {
      try {
        return await fetchCurrentCashSession();
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 404) return null;
        throw error;
      }
    },
    refetchInterval: 60_000,
  });
}

export function useOpenCashSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (initialAmount: number) => openCashSession(initialAmount),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCloseCashSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, countedAmount }: { sessionId: string; countedAmount: number }) =>
      closeCashSession(sessionId, countedAmount),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCashMovement(sessionId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      kind,
      amount,
      reason,
    }: {
      kind: 'supplies' | 'withdrawals';
      amount: number;
      reason: string;
    }) => {
      if (!sessionId) throw new Error('Nenhum caixa aberto');
      return addCashMovement(sessionId, kind, { amount, reason });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
    },
  });
}
