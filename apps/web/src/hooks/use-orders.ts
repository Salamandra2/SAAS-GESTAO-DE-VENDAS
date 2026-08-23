'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelOrder,
  fetchOrderDetail,
  fetchOrders,
  payOrder,
  updateOrderStatus,
} from '@/lib/api-orders';

const POLL = { refetchInterval: 5_000 };

export function useOrders(params: { page: number; status?: string; type?: string }) {
  return useQuery({
    queryKey: ['orders', params],
    queryFn: () => fetchOrders({ ...params, perPage: 20 }),
    ...POLL,
  });
}

export function useOrderDetail(id: string | null) {
  return useQuery({
    queryKey: ['orders', 'detail', id],
    queryFn: () => fetchOrderDetail(id!),
    enabled: !!id,
    refetchInterval: 10_000,
  });
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => updateOrderStatus(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['kds'] });
      void queryClient.invalidateQueries({ queryKey: ['tables'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCancelOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelOrder(id, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['kds'] });
      void queryClient.invalidateQueries({ queryKey: ['tables'] });
    },
  });
}

export function usePayOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payments,
    }: {
      id: string;
      payments: { method: string; amount: number; receivedAmount?: number }[];
    }) => payOrder(id, payments),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['tables'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
