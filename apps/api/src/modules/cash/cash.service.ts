import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import type { CloseSessionDto, MovementDto, OpenSessionDto } from './cash.schemas';

@Injectable()
export class CashService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async open(userId: string, dto: OpenSessionDto) {
    try {
      return await this.db.cashSession.create({
        data: {
          userId,
          status: 'OPEN',
          initialAmount: new Prisma.Decimal(dto.initialAmount),
          notes: dto.notes,
        } as never,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'CASH_SESSION_ALREADY_OPEN',
          message: 'Você já possui um caixa aberto. Feche-o antes de abrir outro.',
        });
      }
      throw error;
    }
  }

  async current(userId: string) {
    const session = await this.db.cashSession.findFirst({
      where: { userId, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });
    if (!session) return null;

    const [salesByMethod, movements] = await Promise.all([
      this.db.payment.groupBy({
        by: ['method'],
        _sum: { amount: true },
        where: { cashSessionId: session.id },
      }),
      this.db.cashMovement.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const cashSales = Number(salesByMethod.find((s) => s.method === 'CASH')?._sum?.amount ?? 0);
    const supplies = movements
      .filter((m) => m.type === 'SUPPLY_IN')
      .reduce((sum, m) => sum + Number(m.amount), 0);
    const withdrawals = movements
      .filter((m) => m.type === 'WITHDRAWAL')
      .reduce((sum, m) => sum + Number(m.amount), 0);
    const expected = Number(session.initialAmount) + cashSales + supplies - withdrawals;

    return {
      ...session,
      initialAmount: Number(session.initialAmount),
      summary: {
        cashSales,
        cardSales: salesByMethod
          .filter((s) => s.method !== 'CASH')
          .reduce((sum, s) => sum + Number(s._sum?.amount ?? 0), 0),
        totalSales: salesByMethod.reduce((sum, s) => sum + Number(s._sum?.amount ?? 0), 0),
        supplies,
        withdrawals,
        expectedAmount: expected,
      },
      movements: movements.map((m) => ({ ...m, amount: Number(m.amount) })),
    };
  }

  async addMovement(userId: string, sessionId: string, type: 'SUPPLY_IN' | 'WITHDRAWAL', dto: MovementDto) {
    const session = await this.db.cashSession.findFirst({ where: { id: sessionId } });
    if (!session || !session.userId) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Sessão não encontrada.' });
    if (session.status !== 'OPEN') {
      throw new ConflictException({ code: 'CASH_SESSION_CLOSED', message: 'Este caixa já está fechado.' });
    }
    if (session.userId !== userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Movimentações apenas no seu próprio caixa.' });
    }

    return this.db.cashMovement.create({
      data: {
        sessionId,
        userId,
        type,
        method: dto.method,
        amount: new Prisma.Decimal(dto.amount),
        reason: dto.reason,
      } as never,
    }).then((m) => ({ ...m, amount: Number(m.amount) }));
  }

  async close(userId: string, sessionId: string, dto: CloseSessionDto) {
    const session = await this.db.cashSession.findFirst({
      where: { id: sessionId },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!session) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Sessão não encontrada.' });
    if (session.status !== 'OPEN') {
      throw new ConflictException({ code: 'CASH_SESSION_CLOSED', message: 'Este caixa já está fechado.' });
    }
    if (session.userId !== userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Feche apenas o seu próprio caixa.' });
    }

    const [salesByMethod, movementsAgg] = await Promise.all([
      this.db.payment.groupBy({ by: ['method'], _sum: { amount: true }, where: { cashSessionId: sessionId } }),
      this.db.cashMovement.groupBy({ by: ['type'], _sum: { amount: true }, where: { sessionId } }),
    ]);

    const sumType = (type: string) =>
      Number(movementsAgg.find((m) => m.type === type)?._sum?.amount ?? 0);

    const cashSales = Number(salesByMethod.find((s) => s.method === 'CASH')?._sum?.amount ?? 0);
    const expected = Number(session.initialAmount) + cashSales + sumType('SUPPLY_IN') - sumType('WITHDRAWAL');
    const counted = dto.countedAmount;

    const updated = await this.db.cashSession.update({
      where: { id: sessionId },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        countedAmount: new Prisma.Decimal(counted),
        expectedAmount: new Prisma.Decimal(expected),
        difference: new Prisma.Decimal(counted - expected),
        notes: dto.notes ?? session.notes,
      },
    });

    return { ...updated, difference: Number(updated.difference) };
  }
}
