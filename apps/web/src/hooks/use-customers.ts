'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAddress,
  createCustomer,
  createZone,
  deleteAddress,
  deleteCustomer,
  deleteZone,
  fetchCustomerDetail,
  fetchCustomers,
  fetchZones,
  updateCustomer,
  updateZone,
} from '@/lib/api-customers';
import { assignCourier } from '@/lib/api-orders';

export function useCustomers(search: string) {
  return useQuery({
    queryKey: ['customers', search],
    queryFn: () => fetchCustomers(search ? { search } : {}),
  });
}

export function useCustomerDetail(id: string | null) {
  return useQuery({
    queryKey: ['customers', 'detail', id],
    queryFn: () => fetchCustomerDetail(id!),
    enabled: !!id,
  });
}

function invalidateCustomers(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['customers'] });
}

export function useCustomerMutations() {
  const queryClient = useQueryClient();
  return {
    create: useMutation({
      mutationFn: createCustomer,
      onSuccess: () => invalidateCustomers(queryClient),
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: { name?: string; phone?: string; email?: string; notes?: string } }) =>
        updateCustomer(id, input),
      onSuccess: () => invalidateCustomers(queryClient),
    }),
    remove: useMutation({
      mutationFn: deleteCustomer,
      onSuccess: () => invalidateCustomers(queryClient),
    }),
    addAddress: useMutation({
      mutationFn: ({ customerId, ...input }: Parameters<typeof createAddress>[1] & { customerId: string }) =>
        createAddress(customerId, input),
      onSuccess: (_data, variables) => {
        void queryClient.invalidateQueries({ queryKey: ['customers', 'detail', variables.customerId] });
      },
    }),
    removeAddress: useMutation({
      mutationFn: ({ addressId, customerId }: { addressId: string; customerId: string }) =>
        deleteAddress(addressId),
      onSuccess: (_data, variables) => {
        void queryClient.invalidateQueries({ queryKey: ['customers', 'detail', variables.customerId] });
      },
    }),
  };
}

export function useZones() {
  return useQuery({ queryKey: ['delivery-zones'], queryFn: fetchZones });
}

export function useZoneMutations() {
  const queryClient = useQueryClient();
  return {
    create: useMutation({
      mutationFn: createZone,
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['delivery-zones'] }),
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: Partial<DeliveryZoneInput> }) => updateZone(id, input),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['delivery-zones'] }),
    }),
    remove: useMutation({
      mutationFn: deleteZone,
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['delivery-zones'] }),
    }),
  };
}

export type DeliveryZoneInput = {
  name: string;
  fee: number;
  minOrderValue?: number | null;
  etaMinutes?: number | null;
  freeAbove?: number | null;
  active?: boolean;
};

export function useAssignCourier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, courierId }: { id: string; courierId: string }) => assignCourier(id, courierId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}
