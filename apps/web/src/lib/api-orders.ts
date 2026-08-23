import { api } from './api-client';

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED';

export const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendente',
  CONFIRMED: 'Confirmado',
  PREPARING: 'Em preparo',
  READY: 'Pronto',
  OUT_FOR_DELIVERY: 'Saiu p/ entrega',
  DELIVERED: 'Entregue',
  COMPLETED: 'Concluído',
  CANCELLED: 'Cancelado',
};

export const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  CONFIRMED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  PREPARING: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
  READY: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  OUT_FOR_DELIVERY: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
  DELIVERED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  COMPLETED: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  CANCELLED: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

export const TYPE_LABELS: Record<string, string> = {
  COUNTER: 'Balcão',
  TABLE: 'Mesa',
  TICKET: 'Comanda',
  DELIVERY: 'Delivery',
  TAKEAWAY: 'Retirada',
};

export interface OrderListItem {
  id: string;
  number: number;
  type: string;
  status: OrderStatus;
  total: number;
  tableName: string | null;
  ticketNumber: number | null;
  zoneName: string | null;
  courierName: string | null;
  customerName: string | null;
  createdAt: string;
}

export interface PaginatedOrders {
  data: OrderListItem[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

export function fetchOrders(params: {
  page?: number;
  perPage?: number;
  status?: string;
  type?: string;
}): Promise<PaginatedOrders> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.perPage) search.set('perPage', String(params.perPage));
  if (params.status) search.set('status', params.status);
  if (params.type) search.set('type', params.type);
  return api<PaginatedOrders>(`/orders?${search.toString()}`);
}

export interface OrderDetail {
  id: string;
  number: number;
  type: string;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  total: number;
  cancelReason: string | null;
  items: { id: string; name: string; unitPrice: number; qty: number; total: number }[];
  payments: { id: string; method: string; amount: number; changeDue: number; paidAt: string | null }[];
  history?: { id: string; fromStatus: string | null; toStatus: string; createdAt: string }[];
}

export function fetchOrderDetail(id: string): Promise<OrderDetail> {
  return api<OrderDetail>(`/orders/${id}`);
}

export function updateOrderStatus(id: string, status: string): Promise<{ id: string; status: string }> {
  return api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export function cancelOrder(id: string, reason: string): Promise<{ id: string; status: string }> {
  return api(`/orders/${id}/cancel`, { method: 'PATCH', body: JSON.stringify({ reason }) });
}

export function addOrderItems(
  id: string,
  items: { productId: string; qty: number; notes?: string }[],
): Promise<{ id: string; total: number }> {
  return api(`/orders/${id}/items`, { method: 'POST', body: JSON.stringify({ items }) });
}

export function payOrder(
  id: string,
  payments: { method: string; amount: number; receivedAmount?: number }[],
): Promise<{ id: string; status: string; total: number; changeDue: number }> {
  return api(`/orders/${id}/payments`, { method: 'POST', body: JSON.stringify({ payments }) });
}

export function assignCourier(id: string, courierId: string): Promise<{ id: string; courierId: string }> {
  return api(`/orders/${id}/courier`, { method: 'PATCH', body: JSON.stringify({ courierId }) });
}

export function fetchStaff(): Promise<{ data: { id: string; name: string }[] }> {
  return api('/users');
}
