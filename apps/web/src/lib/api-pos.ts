import { api } from './api-client';

export interface PosProduct {
  id: string;
  name: string;
  price: number;
  promoPrice: number | null;
  categoryId: string | null;
  category?: { id: string; name: string } | null;
  imageUrl?: string | null;
}

export interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
}

export interface OrderPaymentInput {
  method: 'CASH' | 'CARD_CREDIT' | 'CARD_DEBIT' | 'PIX' | 'TRANSFER';
  amount: number;
  receivedAmount?: number;
}

export interface CreatedOrder {
  id: string;
  number: number;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  changeDue: number | null;
  items: { id: string; nameSnapshot: string; unitPrice: number; qty: number; total: number }[];
}

export function fetchPosProducts(search?: string): Promise<PosProduct[]> {
  const params = search ? `?search=${encodeURIComponent(search)}` : '';
  return api<PosProduct[]>(`/pos/products${params}`);
}

export function createOrder(input: {
  type?: 'COUNTER' | 'TABLE' | 'TICKET' | 'DELIVERY' | 'TAKEAWAY';
  tableId?: string;
  customerId?: string;
  customerName?: string;
  notes?: string;
  items: { productId: string; qty: number; notes?: string }[];
  discountAmount?: number;
  discountReason?: string;
  payments?: OrderPaymentInput[];
}): Promise<CreatedOrder> {
  return api<CreatedOrder>('/orders', { method: 'POST', body: JSON.stringify(input) });
}

export interface CashSession {
  id: string;
  status: 'OPEN' | 'CLOSED';
  initialAmount: number;
  openedAt: string;
  closedAt: string | null;
  countedAmount: number | null;
  expectedAmount: number | null;
  difference: number | null;
  user?: { id: string; name: string } | null;
  summary?: {
    initialAmount: number;
    cashSales: number;
    cardSales: number;
    totalSales: number;
    supplies: number;
    withdrawals: number;
    expectedAmount: number;
  };
  movements?: {
    id: string;
    type: string;
    amount: number;
    reason: string | null;
    createdAt: string;
    user?: { name: string } | null;
  }[];
}

export function openCashSession(initialAmount: number): Promise<CashSession> {
  return api<CashSession>('/cash/sessions/open', {
    method: 'POST',
    body: JSON.stringify({ initialAmount }),
  });
}

export function fetchCurrentCashSession(): Promise<CashSession> {
  return api<CashSession>('/cash/sessions/current');
}

export function closeCashSession(sessionId: string, countedAmount: number): Promise<CashSession> {
  return api<CashSession>(`/cash/sessions/${sessionId}/close`, {
    method: 'POST',
    body: JSON.stringify({ countedAmount }),
  });
}

export function addCashMovement(
  sessionId: string,
  kind: 'supplies' | 'withdrawals',
  input: { amount: number; reason: string },
): Promise<{ id: string; type: string; amount: number }> {
  return api(`/cash/sessions/${sessionId}/${kind}`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
