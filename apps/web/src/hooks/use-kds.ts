'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { updateOrderStatus } from '@/lib/api-orders';

const POLL = { refetchInterval: 5_000 };

export interface KdsOrder {
  id: string;
  number: number;
  ticketNumber: number | null;
  type: string;
  status: 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'READY';
  tableName: string | null;
  customerName: string | null;
  createdAt: string;
  items: { id: string; name: string; qty: number; notes: string | null }[];
}

export function useKdsQueue() {
  return useQuery({ queryKey: ['kds', 'queue'], queryFn: () => api<KdsOrder[]>('/kds/orders'), ...POLL });
}

export function useKdsAdvance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => updateOrderStatus(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['kds'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['tables'] });
    },
  });
}
