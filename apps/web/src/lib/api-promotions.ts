import { api } from './api-client';

export interface CouponDto {
  id: string;
  code: string;
  maxUses: number | null;
  uses: number;
  perCustomerLimit: number | null;
  expiresAt: string | null;
  active: boolean;
}

export interface PromotionDto {
  id: string;
  name: string;
  type: 'PERCENT' | 'FIXED' | 'FREE_PRODUCT' | 'HAPPY_HOUR';
  value: number | null;
  scope: 'ALL' | 'CATEGORY' | 'PRODUCT';
  scopeCategoryName: string | null;
  scopeProductName: string | null;
  freeProductName: string | null;
  freeProductPrice: number | null;
  startsAt: string;
  endsAt: string | null;
  daysHours: { days: number[]; start: string; end: string } | null;
  minOrderValue: number | null;
  usageLimit: number | null;
  usedCount: number;
  active: boolean;
  coupons: CouponDto[];
}

export const PROMO_TYPE_LABELS: Record<string, string> = {
  PERCENT: 'Desconto %',
  FIXED: 'Desconto fixo',
  FREE_PRODUCT: 'Produto grátis',
  HAPPY_HOUR: 'Happy hour',
};

export const SCOPE_LABELS: Record<string, string> = {
  ALL: 'Tudo',
  CATEGORY: 'Categoria',
  PRODUCT: 'Produto',
};

export function fetchPromotions(): Promise<PromotionDto[]> {
  return api('/promotions');
}

export interface PromotionInput {
  name: string;
  type: string;
  value?: number | null;
  scope?: string;
  scopeProductId?: string | null;
  freeProductId?: string | null;
  endsAt?: string | null;
  minOrderValue?: number | null;
  usageLimit?: number | null;
}

export function createPromotion(input: PromotionInput): Promise<{ id: string }> {
  return api('/promotions', { method: 'POST', body: JSON.stringify(input) });
}

export function updatePromotion(id: string, input: Partial<PromotionInput> & { active?: boolean }): Promise<{ id: string }> {
  return api(`/promotions/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deletePromotion(id: string): Promise<{ ok: boolean }> {
  return api(`/promotions/${id}`, { method: 'DELETE' });
}

export function createCoupon(
  promotionId: string,
  input: { code: string; maxUses?: number; perCustomerLimit?: number; expiresAt?: string },
): Promise<{ id: string; code: string }> {
  return api(`/promotions/${promotionId}/coupons`, { method: 'POST', body: JSON.stringify(input) });
}

export function deleteCoupon(couponId: string): Promise<{ ok: boolean }> {
  return api(`/promotions/coupons/${couponId}`, { method: 'DELETE' });
}
