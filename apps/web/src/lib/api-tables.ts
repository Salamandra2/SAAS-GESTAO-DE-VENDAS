import { api } from './api-client';

export interface TableItem {
  id: string;
  name: string;
  seats: number;
  position: number;
  status: 'FREE' | 'OCCUPIED' | 'RESERVED' | 'AWAITING_PAYMENT';
  openOrdersCount: number;
  openTotal: number;
}

export const TABLE_STATUS_LABELS: Record<string, string> = {
  FREE: 'Livre',
  OCCUPIED: 'Ocupada',
  RESERVED: 'Reservada',
  AWAITING_PAYMENT: 'Aguardando pgto.',
};

export function fetchTables(): Promise<TableItem[]> {
  return api<TableItem[]>('/tables');
}

export function createTable(input: { name: string; seats?: number }): Promise<TableItem> {
  return api<TableItem>('/tables', { method: 'POST', body: JSON.stringify(input) });
}

export function updateTable(
  id: string,
  input: { name?: string; seats?: number; status?: string },
): Promise<TableItem> {
  return api<TableItem>(`/tables/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteTable(id: string): Promise<{ id: string }> {
  return api(`/tables/${id}`, { method: 'DELETE' });
}

export function transferTable(id: string, targetTableId: string) {
  return api(`/tables/${id}/transfer`, {
    method: 'POST',
    body: JSON.stringify({ targetTableId }),
  });
}

export function mergeTables(id: string, sourceTableId: string) {
  return api(`/tables/${id}/merge`, {
    method: 'POST',
    body: JSON.stringify({ sourceTableId }),
  });
}
