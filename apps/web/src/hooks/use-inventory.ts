'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInventoryItem,
  deleteInventoryItem,
  fetchInventoryAlerts,
  fetchInventoryItems,
  fetchInventoryMovements,
  registerMovement,
  updateInventoryItem,
} from '@/lib/api-inventory';

export function useInventoryItems(params: { page?: number; search?: string; kind?: string }) {
  const { page = 1, search, kind } = params;
  return useQuery({
    queryKey: ['inventory', 'items', { page, search, kind }],
    queryFn: () => fetchInventoryItems({ page, search, kind }),
  });
}

export function useInventoryAlerts() {
  return useQuery({ queryKey: ['inventory', 'alerts'], queryFn: fetchInventoryAlerts });
}

export function useInventoryMovements(params: { page?: number; itemId?: string }) {
  const { page = 1, itemId } = params;
  return useQuery({
    queryKey: ['inventory', 'movements', { page, itemId }],
    queryFn: () => fetchInventoryMovements({ page, itemId }),
  });
}

export function useInventoryMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const create = useMutation({ mutationFn: createInventoryItem, onSuccess: invalidate });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Record<string, unknown> }) =>
      updateInventoryItem(id, input),
    onSuccess: invalidate,
  });
  const remove = useMutation({ mutationFn: deleteInventoryItem, onSuccess: invalidate });
  const register = useMutation({
    mutationFn: (vars: {
      itemId: string;
      type: 'IN' | 'OUT' | 'ADJUSTMENT' | 'LOSS';
      qty?: number;
      countedQty?: number;
      unitCost?: number;
      reason?: string;
    }) =>
      registerMovement(vars.itemId, {
        type: vars.type,
        qty: vars.qty,
        countedQty: vars.countedQty,
        unitCost: vars.unitCost,
        reason: vars.reason,
      }),
    onSuccess: invalidate,
  });

  return { create, update, remove, register };
}
