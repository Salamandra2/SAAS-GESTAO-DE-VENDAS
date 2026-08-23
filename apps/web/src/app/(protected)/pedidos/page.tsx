'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Bike } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz, formatTime } from '@/lib/format';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  TYPE_LABELS,
  fetchStaff,
} from '@/lib/api-orders';
import {
  useCancelOrder,
  useOrders,
  useUpdateOrderStatus,
} from '@/hooks/use-orders';
import { useAssignCourier } from '@/hooks/use-customers';

const NEXT_ACTIONS: Record<string, { status: string; label: string }[]> = {
  PENDING: [
    { status: 'CONFIRMED', label: 'Confirmar' },
    { status: 'PREPARING', label: 'Preparar' },
    { status: 'READY', label: 'Pronto' },
  ],
  CONFIRMED: [{ status: 'PREPARING', label: 'Preparar' }],
  PREPARING: [{ status: 'READY', label: 'Pronto' }],
};

export default function PedidosPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const can = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [cancelTarget, setCancelTarget] = useState<{ id: string; number: number } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const ordersQuery = useOrders({
    page,
    status: statusFilter || undefined,
    type: typeFilter || undefined,
  });
  const advance = useUpdateOrderStatus();
  const cancelMutation = useCancelOrder();
  const assignCourierMutation = useAssignCourier();
  const canDelivery = can('delivery.manage');
  const staffQuery = useQuery({
    queryKey: ['staff'],
    queryFn: fetchStaff,
    enabled: canDelivery,
    staleTime: 60_000,
  });

  const orders = ordersQuery.data?.data ?? [];
  const meta = ordersQuery.data?.meta;

  async function handleCancel() {
    if (!cancelTarget) return;
    setError(null);
    try {
      await cancelMutation.mutateAsync({ id: cancelTarget.id, reason: cancelReason.trim() });
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao cancelar pedido.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          className="rounded-md border bg-card px-3 py-2 text-sm"
          aria-label="Filtrar por status"
        >
          <option value="">Todos os status</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(event) => {
            setTypeFilter(event.target.value);
            setPage(1);
          }}
          className="rounded-md border bg-card px-3 py-2 text-sm"
          aria-label="Filtrar por tipo"
        >
          <option value="">Todos os tipos</option>
          {Object.entries(TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {meta && (
          <span className="text-sm text-muted-foreground">
            {meta.total} pedidos
          </span>
        )}
      </div>

      {ordersQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar pedidos...</p>
      ) : orders.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Nenhum pedido encontrado.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Nº</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Hora</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((order) => (
                <tr key={order.id} className="hover:bg-accent/40">
                  <td className="px-4 py-3 font-semibold">
                    #{order.number}
                    {order.ticketNumber != null && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        (comanda {order.ticketNumber})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      {TYPE_LABELS[order.type] ?? order.type}
                      {order.tableName ? ` · ${order.tableName}` : ''}
                      {order.type === 'DELIVERY' && order.zoneName ? ` · ${order.zoneName}` : ''}
                      {order.type === 'DELIVERY' && order.customerName ? (
                        <span className="text-xs text-muted-foreground">({order.customerName})</span>
                      ) : null}
                    </div>
                    {canDelivery && order.type === 'DELIVERY' &&
                      !['COMPLETED', 'CANCELLED'].includes(order.status) && (
                        <CourierSelect
                          couriers={(staffQuery.data?.data ?? []).map((u) => ({ id: u.id, name: u.name }))}
                          current={order.courierName}
                          disabled={assignCourierMutation.isPending}
                          onAssign={async (courierId) => {
                            setError(null);
                            try {
                              await assignCourierMutation.mutateAsync({ id: order.id, courierId });
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Falha ao atribuir entregador.');
                            }
                          }}
                        />
                      )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className={STATUS_COLORS[order.status]}>
                      {STATUS_LABELS[order.status] ?? order.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatTime(order.createdAt)}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatKz(order.total)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {(NEXT_ACTIONS[order.status] ?? []).map((action) => (
                        <Button
                          key={action.status}
                          size="sm"
                          variant="outline"
                          disabled={advance.isPending}
                          onClick={async () => {
                            setError(null);
                            try {
                              await advance.mutateAsync({ id: order.id, status: action.status });
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Falha ao avançar status.');
                            }
                          }}
                        >
                          {action.label}
                        </Button>
                      ))}
                      {!['COMPLETED', 'CANCELLED'].includes(order.status) &&
                        can('orders.cancel') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => setCancelTarget({ id: order.id, number: order.number })}
                          >
                            Cancelar
                          </Button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground">
            {meta.page} / {meta.totalPages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= meta.totalPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Cancelar pedido #{cancelTarget.number}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="cancel-reason">Motivo do cancelamento</Label>
                <Input
                  id="cancel-reason"
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  placeholder="Ex.: cliente desistiu"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setCancelTarget(null)}>
                  Voltar
                </Button>
                <Button
                  variant="destructive"
                  disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
                  onClick={handleCancel}
                >
                  Confirmar cancelamento
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function CourierSelect({
  couriers,
  current,
  disabled,
  onAssign,
}: {
  couriers: { id: string; name: string }[];
  current: string | null;
  disabled: boolean;
  onAssign: (courierId: string) => void;
}) {
  return (
    <div className="mt-1 flex items-center gap-1 text-xs">
      <Bike className="h-3 w-3 text-muted-foreground" />
      {current ? (
        <span className="text-muted-foreground">Entrega: {current}</span>
      ) : (
        <select
          className="rounded border bg-card px-1 py-0.5 text-xs"
          value=""
          disabled={disabled}
          aria-label="Atribuir entregador"
          onChange={(event) => {
            if (event.target.value) onAssign(event.target.value);
            event.target.value = '';
          }}
        >
          <option value="">Entregador…</option>
          {couriers.map((courier) => (
            <option key={courier.id} value={courier.id}>
              {courier.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
