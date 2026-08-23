import { Inject, Injectable } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';

const PAID_STATUSES: OrderStatus[] = ['COMPLETED', 'DELIVERED'];

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

@Injectable()
export class DashboardService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async summary() {
    const now = new Date();
    const todayStart = startOfDay(now);
    const weekStart = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));

    const paidWhere = {
      status: { in: PAID_STATUSES },
      createdAt: { gte: todayStart },
    };

    const [todayAgg, topItems, recentOrders, openCashSession, weekOrders] = await Promise.all([
      this.db.order.aggregate({
        where: paidWhere,
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.db.orderItem.groupBy({
        by: ['productId'],
        _sum: { qty: true, total: true },
        where: { order: paidWhere },
        orderBy: { _sum: { qty: 'desc' } },
        take: 5,
      }),
      this.db.order.findMany({
        where: paidWhere,
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          number: true,
          type: true,
          status: true,
          total: true,
          createdAt: true,
        },
      }),
      this.db.cashSession.findFirst({
        where: { status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
        select: { id: true, openedAt: true, user: { select: { name: true } } },
      }),
      this.db.order.findMany({
        where: { status: { in: PAID_STATUSES }, createdAt: { gte: weekStart } },
        select: { total: true, createdAt: true },
      }),
    ]);

    const revenueToday = Number(todayAgg._sum?.total ?? 0);
    const ordersToday = todayAgg._count?._all ?? 0;

    const seriesMap = new Map<string, { revenue: number; count: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = startOfDay(new Date(now.getTime() - i * 24 * 60 * 60 * 1000));
      seriesMap.set(d.toISOString().slice(0, 10), { revenue: 0, count: 0 });
    }
    for (const order of weekOrders) {
      const key = startOfDay(order.createdAt).toISOString().slice(0, 10);
      const entry = seriesMap.get(key);
      if (entry) {
        entry.revenue += Number(order.total);
        entry.count += 1;
      }
    }
    const series = [...seriesMap.entries()].map(([date, v]) => ({
      date,
      label: new Date(`${date}T12:00:00`).toLocaleDateString('pt-PT', { weekday: 'short' }),
      revenue: Math.round(v.revenue * 100) / 100,
      count: v.count,
    }));

    const productIds = topItems.map((item) => item.productId);
    const products = productIds.length
      ? await this.db.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, name: true },
        })
      : [];
    const nameById = new Map(products.map((p) => [p.id, p.name]));

    return {
      metrics: {
        revenueToday,
        ordersToday,
        avgTicket: ordersToday > 0 ? Math.round((revenueToday / ordersToday) * 100) / 100 : 0,
        openCashSession: openCashSession
          ? {
              id: openCashSession.id,
              openedAt: openCashSession.openedAt,
              openedByName: openCashSession.user.name,
            }
          : null,
      },
      series,
      topProducts: topItems.map((item) => ({
        productId: item.productId,
        name: nameById.get(item.productId) ?? 'Produto',
        qty: Number(item._sum?.qty ?? 0),
        total: Number(item._sum?.total ?? 0),
      })),
      recentOrders: recentOrders.map((order) => ({
        ...order,
        total: Number(order.total),
      })),
    };
  }
}
