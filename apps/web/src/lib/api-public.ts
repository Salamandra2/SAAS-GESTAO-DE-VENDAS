'use client';

export interface PublicMenuOption {
  id: string;
  name: string;
  extraPrice: number;
  isDefault: boolean;
}

export interface PublicMenuGroup {
  id: string;
  name: string;
  selection: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  minSelect: number;
  maxSelect: number | null;
  options: PublicMenuOption[];
}

export interface PublicMenuProduct {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  promoPrice: number | null;
  prepTimeMin: number | null;
  optionGroups: PublicMenuGroup[];
}

export interface PublicMenu {
  tenant: { slug: string; name: string; logoUrl: string | null };
  table: { id: string; name: string } | null;
  categories: { id: string; name: string; products: PublicMenuProduct[] }[];
}

export class PublicApiError extends Error {
  code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

async function publicRequest<T>(path: string, options: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers as Record<string, string>),
    },
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {}
  const body = json as
    | { data?: T; error?: { code?: string; message?: string } }
    | null;
  if (!res.ok) {
    throw new PublicApiError(
      body?.error?.message ?? 'Erro inesperado.',
      body?.error?.code ?? 'UNKNOWN',
    );
  }
  return body!.data as T;
}

export function fetchPublicMenu(slug: string, tableToken?: string): Promise<PublicMenu> {
  const search = new URLSearchParams({ slug });
  if (tableToken) search.set('mesa', tableToken);
  return publicRequest<PublicMenu>(`/public/menu?${search.toString()}`, {});
}

export interface PublicOrderInput {
  slug?: string;
  tableToken?: string;
  type: 'TAKEAWAY' | 'QR_TABLE';
  customerName: string;
  customerPhone?: string;
  notes?: string;
  items: { productId: string; qty: number; notes?: string; optionIds: string[] }[];
}

export function submitPublicOrder(input: PublicOrderInput): Promise<{ id: string; number: number; total: number }> {
  return publicRequest('/public/orders', { method: 'POST', body: JSON.stringify(input) });
}
