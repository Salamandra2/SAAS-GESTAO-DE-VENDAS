'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/format';
import { TYPE_LABELS } from '@/lib/api-orders';
import { useKdsAdvance, useKdsQueue, type KdsOrder } from '@/hooks/use-kds';

const COLUMNS: { status: KdsOrder['status']; title: string; next: string | null; nextLabel: string }[] = [
  { status: 'PENDING', title: 'Pendente', next: 'PREPARING', nextLabel: 'Iniciar preparo' },
  { status: 'PREPARING', title: 'Em preparo', next: 'READY', nextLabel: 'Marcar pronto' },
  { status: 'READY', title: 'Pronto', next: 'COMPLETED', nextLabel: 'Entregar' },
];

function elapsedMinutes(createdAt: string): number {
  return Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000);
}

function useTick(intervalMs = 30_000) {
  const [, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow((n) => n + 1), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
}

export default function KdsPage() {
  const queueQuery = useKdsQueue();
  const advance = useKdsAdvance();
  useTick();

  const orders = queueQuery.data ?? [];

  function elapsedClass(minutes: number): string {
    if (minutes >= 20) return 'bg-red-500/15 border-red-500/60 text-red-300';
    if (minutes >= 10) return 'bg-yellow-500/10 border-yellow-500/50 text-yellow-200';
    return 'bg-card border-border text-foreground';
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-gray-950 p-4 text-gray-100 dark:bg-transparent">
      {queueQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar fila...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNS.map((column) => {
            const columnOrders = orders.filter((order) => order.status === column.status);
            return (
              <section key={column.status} className="rounded-xl bg-gray-900 p-3">
                <header className="mb-3 flex items-center justify-between px-1">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-gray-300">
                    {column.title}
                  </h2>
                  <span className="rounded-full bg-gray-800 px-2 py-0.5 text-xs font-semibold text-gray-400">
                    {columnOrders.length}
                  </span>
                </header>
                <div className="space-y-3">
                  {columnOrders.length === 0 && (
                    <p className="py-8 text-center text-sm text-gray-600">Vazio</p>
                  )}
                  {columnOrders.map((order) => {
                    const minutes = elapsedMinutes(order.createdAt);
                    return (
                      <article
                        key={order.id}
                        className={`rounded-lg border p-3 shadow ${elapsedClass(minutes)}`}
                      >
                        <div className="flex items-baseline justify-between">
                          <span className="text-xl font-black">
                            #{order.ticketNumber ?? order.number}
                          </span>
                          <span className="flex items-center gap-1 text-xs font-medium opacity-80">
                            <Clock className="h-3.5 w-3.5" />
                            {minutes} min · {formatTime(order.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs opacity-70">
                          {TYPE_LABELS[order.type] ?? order.type}
                          {order.tableName ? ` · ${order.tableName}` : ''}
                          {order.customerName ? ` · ${order.customerName}` : ''}
                        </p>
                        <ul className="mt-2 space-y-1 text-sm">
                          {order.items.map((item) => (
                            <li key={item.id}>
                              <span className="font-bold">{item.qty}×</span> {item.name}
                              {item.notes && (
                                <span className="block pl-6 text-xs italic text-orange-300">
                                  ↳ {item.notes}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                        {column.next && (
                          <Button
                            size="sm"
                            className="mt-3 w-full"
                            disabled={advance.isPending}
                            onClick={() => advance.mutate({ id: order.id, status: column.next! })}
                          >
                            {column.nextLabel}
                            <ArrowRight className="ml-1 h-4 w-4" />
                          </Button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
