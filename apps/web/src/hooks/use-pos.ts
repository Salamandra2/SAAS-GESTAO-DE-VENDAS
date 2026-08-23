'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createOrder,
  fetchPosProducts,
  type CartItem,
  type CreatedOrder,
  type OrderPaymentInput,
  type PosProduct,
} from '@/lib/api-pos';

export function usePosProducts(search: string) {
  return useQuery<PosProduct[]>({
    queryKey: ['pos', 'products', search],
    queryFn: () => fetchPosProducts(search || undefined),
  });
}

interface CreateOrderVars {
  items: { productId: string; qty: number }[];
  discountAmount?: number;
  discountReason?: string;
  payments?: OrderPaymentInput[];
  tableId?: string;
  type?: 'COUNTER' | 'TABLE' | 'TICKET' | 'DELIVERY' | 'TAKEAWAY';
}

export function useCreateOrder(options?: { onSuccess?: (order: CreatedOrder) => void }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: CreateOrderVars) =>
      createOrder({
        ...vars,
        items: vars.items.map(({ productId, qty }) => ({ productId, qty })),
      }),
    onSuccess: (order) => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      options?.onSuccess?.(order);
    },
  });
}

export function cartSubtotal(items: CartItem[]): number {
  return Math.round(items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0) * 100) / 100;
}
