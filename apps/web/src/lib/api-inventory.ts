'use client';

import { api } from './api-client';

export type StockStatus = 'OK' | 'LOW' | 'OUT';

export interface InventoryItemDto {
  id: string;
  kind: string;
  name: string;
  sku: string | null;
  unit: string;
  currentQty: number;
  minQty: number | null;
  maxQty: number | null;
  unitCost: number | null;
  perishable: boolean;
  shelfLifeDays: number | null;
  active: boolean;
  notes: string | null;
  status: StockStatus;
}

export interface PaginatedInventory {
  data: InventoryItemDto[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

export interface InventoryAlert {
  id: string;
  name: string;
  unit: string;
  currentQty: number;
  minQty: number;
  maxQty: number | null;
  status: StockStatus;
  suggestedQty: number;
}

export interface InventoryMovementDto {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  type: string;
  qty: number;
  unitCost: number | null;
  refType: string | null;
  refId: string | null;
  reason: string | null;
  userName: string | null;
  createdAt: string;
}

export const UNIT_LABELS: Record<string, string> = {
  UN: 'un',
  KG: 'kg',
  G: 'g',
  L: 'L',
  ML: 'ml',
  BOX: 'caixa',
  PACK: 'pacote',
};

export function fetchInventoryItems(params: {
  page?: number;
  search?: string;
  kind?: string;
}): Promise<PaginatedInventory> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.search) search.set('search', params.search);
  if (params.kind) search.set('kind', params.kind);
  return api<PaginatedInventory>(`/inventory/items?${search.toString()}`);
}

export function createInventoryItem(
  input: Partial<Omit<InventoryItemDto, 'status'>> & { name: string },
): Promise<InventoryItemDto> {
  return api('/inventory/items', { method: 'POST', body: JSON.stringify(input) });
}

export function updateInventoryItem(
  id: string,
  input: Partial<Omit<InventoryItemDto, 'status'>>,
): Promise<InventoryItemDto> {
  return api(`/inventory/items/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteInventoryItem(id: string): Promise<{ id: string; deleted: boolean }> {
  return api(`/inventory/items/${id}`, { method: 'DELETE' });
}

export function fetchInventoryAlerts(): Promise<InventoryAlert[]> {
  return api<InventoryAlert[]>('/inventory/alerts');
}

export function fetchInventoryMovements(params: {
  page?: number;
  itemId?: string;
}): Promise<{ data: InventoryMovementDto[]; meta: { page: number; total: number; totalPages: number } }> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.itemId) search.set('itemId', params.itemId);
  return api(`/inventory/movements?${search.toString()}`);
}

export function registerMovement(
  itemId: string,
  input: {
    type: 'IN' | 'OUT' | 'ADJUSTMENT' | 'LOSS';
    qty?: number;
    countedQty?: number;
    unitCost?: number;
    reason?: string;
  },
): Promise<InventoryItemDto & { delta: number }> {
  return api(`/inventory/items/${itemId}/movements`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
