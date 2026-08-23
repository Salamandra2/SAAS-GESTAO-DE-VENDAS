'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCoupon,
  createPromotion,
  deleteCoupon,
  deletePromotion,
  fetchPromotions,
  updatePromotion,
} from '@/lib/api-promotions';

export function usePromotions() {
  return useQuery({ queryKey: ['promotions'], queryFn: fetchPromotions });
}

function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['promotions'] });
}

export function usePromotionMutations() {
  const queryClient = useQueryClient();
  return {
    create: useMutation({ mutationFn: createPromotion, onSuccess: () => invalidate(queryClient) }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: Parameters<typeof updatePromotion>[1] }) =>
        updatePromotion(id, input),
      onSuccess: () => invalidate(queryClient),
    }),
    remove: useMutation({ mutationFn: deletePromotion, onSuccess: () => invalidate(queryClient) }),
    addCoupon: useMutation({
      mutationFn: ({
        promotionId,
        ...input
      }: { promotionId: string } & Parameters<typeof createCoupon>[1]) =>
        createCoupon(promotionId, input),
      onSuccess: () => invalidate(queryClient),
    }),
    removeCoupon: useMutation({
      mutationFn: deleteCoupon,
      onSuccess: () => invalidate(queryClient),
    }),
  };
}
