'use client';

import {
  Banknote,
  Clock,
  Loader2,
  Receipt,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SalesChart } from '@/components/dashboard/sales-chart';
import { StatCard } from '@/components/dashboard/stat-card';
import { useDashboard } from '@/hooks/use-dashboard';
import { formatKz, formatNumber, formatTime } from '@/lib/format';

const TYPE_LABELS: Record<string, string> = {
  COUNTER: 'Balcão',
  TABLE: 'Mesa',
  TICKET: 'Senha',
  DELIVERY: 'Delivery',
  TAKEAWAY: 'Retirada',
};

export default function DashboardPage() {
  const { data, isLoading, isError } = useDashboard();

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Não foi possível carregar o dashboard</CardTitle>
          <CardDescription>Verifique se a API está rodando e tente recarregar a página.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { metrics, series, topProducts, recentOrders } = data;
  const weekTotal = series.reduce((sum, point) => sum + point.revenue, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Visão geral do seu negócio hoje.</p>
        </div>
        {metrics.openCashSession ? (
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Clock className="h-3.5 w-3.5" />
            Caixa aberto por {metrics.openCashSession.openedByName} ·{' '}
            {formatTime(metrics.openCashSession.openedAt)}
          </span>
        ) : (
          <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
            Caixa fechado
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Receita hoje"
          value={formatKz(metrics.revenueToday)}
          hint={`Últimos 7 dias: ${formatKz(weekTotal)}`}
          icon={Banknote}
          accent
        />
        <StatCard title="Pedidos hoje" value={formatNumber(metrics.ordersToday)} icon={ShoppingCart} />
        <StatCard title="Ticket médio" value={formatKz(metrics.avgTicket)} icon={Receipt} />
        <StatCard
          title="Semana (receita)"
          value={formatKz(weekTotal)}
          icon={TrendingUp}
          hint={`${formatNumber(series.reduce((s, p) => s + p.count, 0))} pedidos pagos`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Vendas dos últimos 7 dias</CardTitle>
            <CardDescription>Receita por dia (pedidos concluídos e entregues)</CardDescription>
          </CardHeader>
          <CardContent>
            <SalesChart data={series} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Mais vendidos (hoje)</CardTitle>
            <CardDescription>Top 5 produtos por quantidade</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma venda registrada hoje ainda.</p>
            ) : (
              topProducts.map((product, index) => (
                <div key={product.productId} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                      {index + 1}
                    </span>
                    {product.name}
                  </span>
                  <span className="text-muted-foreground">
                    {formatNumber(product.qty)}× · {formatKz(product.total)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pedidos recentes (hoje)</CardTitle>
          <CardDescription>Últimos pedidos pagos do dia</CardDescription>
        </CardHeader>
        <CardContent>
          {recentOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum pedido pago hoje. Eles aparecerão aqui em tempo real.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="pb-2 font-medium">#</th>
                  <th className="pb-2 font-medium">Tipo</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Hora</th>
                  <th className="pb-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map((order) => (
                  <tr key={order.id} className="border-b last:border-0">
                    <td className="py-2 font-mono">{order.number}</td>
                    <td className="py-2">{TYPE_LABELS[order.type] ?? order.type}</td>
                    <td className="py-2">{order.status}</td>
                    <td className="py-2 text-muted-foreground">{formatTime(order.createdAt)}</td>
                    <td className="py-2 text-right font-medium">{formatKz(order.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
