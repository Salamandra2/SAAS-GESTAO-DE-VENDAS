import { api } from './api-client';

export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  ordersCount: number;
}

export interface CustomerAddressDto {
  id: string;
  label: string | null;
  street: string;
  number: string | null;
  complement: string | null;
  district: string | null;
  reference: string | null;
  deliveryZoneId: string | null;
  isDefault: boolean;
}

export interface CustomerDetailDto extends CustomerDto {
  addresses: CustomerAddressDto[];
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

export function fetchCustomers(params: { search?: string } = {}): Promise<Paginated<CustomerDto>> {
  const search = new URLSearchParams();
  if (params.search) search.set('search', params.search);
  return api<Paginated<CustomerDto>>(`/customers?${search.toString()}`);
}

export function fetchCustomerDetail(id: string): Promise<CustomerDetailDto> {
  return api<CustomerDetailDto>(`/customers/${id}`);
}

export function createCustomer(input: {
  name: string;
  phone: string;
  email?: string;
  notes?: string;
}): Promise<{ id: string }> {
  return api('/customers', { method: 'POST', body: JSON.stringify(input) });
}

export function updateCustomer(
  id: string,
  input: { name?: string; phone?: string; email?: string; notes?: string },
): Promise<{ id: string }> {
  return api(`/customers/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteCustomer(id: string): Promise<{ deleted: boolean }> {
  return api(`/customers/${id}`, { method: 'DELETE' });
}

export function createAddress(
  customerId: string,
  input: {
    label?: string;
    street: string;
    number?: string;
    district?: string;
    reference?: string;
    deliveryZoneId?: string | null;
    isDefault: boolean;
  },
): Promise<{ id: string }> {
  return api(`/customers/${customerId}/addresses`, { method: 'POST', body: JSON.stringify(input) });
}

export function deleteAddress(addressId: string): Promise<{ ok: boolean }> {
  return api(`/customers/addresses/${addressId}`, { method: 'DELETE' });
}

export interface DeliveryZoneDto {
  id: string;
  name: string;
  fee: number;
  minOrderValue: number | null;
  etaMinutes: number | null;
  freeAbove: number | null;
  active: boolean;
  position: number;
}

export function fetchZones(): Promise<DeliveryZoneDto[]> {
  return api<DeliveryZoneDto[]>('/delivery/zones');
}

export function createZone(input: {
  name: string;
  fee: number;
  minOrderValue?: number | null;
  etaMinutes?: number | null;
  freeAbove?: number | null;
}): Promise<{ id: string }> {
  return api('/delivery/zones', { method: 'POST', body: JSON.stringify(input) });
}

export function updateZone(id: string, input: Partial<DeliveryZoneDto>): Promise<{ id: string }> {
  return api(`/delivery/zones/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteZone(id: string): Promise<{ ok: boolean }> {
  return api(`/delivery/zones/${id}`, { method: 'DELETE' });
}
