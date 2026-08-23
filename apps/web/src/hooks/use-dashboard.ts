'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export interface DashboardSummary {
  metrics: {
    revenueToday: number;
    ordersToday: number;
    avgTicket: number;
    openCashSession: { id: string; openedAt: string; openedByName: string } | null;
  };
  series: { date: string; label: string; revenue: number; count: number }[];
  topProducts: { productId: string; name: string; qty: number; total: number }[];
  recentOrders: {
    id: string;
    number: number;
    type: string;
    status: string;
    total: number;
    createdAt: string;
  }[];
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => api<DashboardSummary>('/dashboard/summary'),
    refetchInterval: 60_000,
  });
}
