import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import { buildPaginated, normalizePagination } from '../../common/utils/pagination';
import type {
  CreateCategoryDto,
  CreateTransactionDto,
  ListTransactionsQueryDto,
  SummaryQueryDto,
  UpdateTransactionDto,
} from './finance.schemas';

@Injectable()
export class FinanceService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async listCategories() {
    const categories = await this.db.financialCategory.findMany({
      orderBy: [{ direction: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { transactions: true } } },
    });
    return categories.map((category) => ({
      id: category.id,
      direction: category.direction,
      name: category.name,
      active: category.active,
      transactionsCount: category._count.transactions,
    }));
  }

  async createCategory(dto: CreateCategoryDto) {
    try {
      const category = await this.db.financialCategory.create({
        data: { direction: dto.direction, name: dto.name } as never,
      });
      await this.audit.write({
        action: 'FINANCE_CATEGORY_SAVED',
        entityType: 'financial_category',
        entityId: category.id,
        after: { name: category.name, direction: category.direction },
      });
      return { id: category.id };
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'CATEGORY_NAME_TAKEN',
          message: `A categoria "${dto.name}" já existe para ${dto.direction}.`,
        });
      }
      throw error;
    }
  }

  async removeCategory(id: string) {
    const category = await this.db.financialCategory.findFirst({ where: { id } });
    if (!category) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Categoria não encontrada.' });
    const inUse = await this.db.financialTransaction.count({ where: { categoryId: id } });
    if (inUse > 0) {
      throw new ConflictException({
        code: 'CATEGORY_IN_USE',
        message: 'Categoria com transações associadas não pode ser removida.',
      });
    }
    await this.db.financialCategory.delete({ where: { id } });
    await this.audit.write({
      action: 'FINANCE_CATEGORY_DELETED',
      entityType: 'financial_category',
      entityId: id,
      before: { name: category.name },
    });
    return { ok: true };
  }

  async listTransactions(query: ListTransactionsQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      ...(query.direction ? { direction: query.direction } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            OR: [
              ...(query.from ? [{ paidAt: { gte: query.from } }] : []),
              ...(query.from ? [{ dueDate: { gte: query.from }, paidAt: null }] : []),
              ...(query.to ? [{ paidAt: { lte: query.to } }] : []),
              ...(query.to ? [{ dueDate: { lte: query.to }, paidAt: null }] : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.financialTransaction.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
        include: { category: { select: { name: true } } },
      }),
      this.db.financialTransaction.count({ where }),
    ]);
    return buildPaginated(
      rows.map((transaction) => ({
        id: transaction.id,
        direction: transaction.direction,
        description: transaction.description,
        amount: Number(transaction.amount),
        status: transaction.status,
        method: transaction.method,
        dueDate: transaction.dueDate,
        paidAt: transaction.paidAt,
        categoryName: transaction.category?.name ?? null,
      })),
      total,
      pagination,
    );
  }

  async createTransaction(userId: string, dto: CreateTransactionDto) {
    if (dto.categoryId) {
      const category = await this.db.financialCategory.findFirst({ where: { id: dto.categoryId } });
      if (!category) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Categoria não encontrada.' });
    }
    const paidAt = dto.status === 'PAID' ? (dto.paidAt ?? new Date()) : (dto.paidAt ?? null);
    const transaction = await this.db.financialTransaction.create({
      data: {
        direction: dto.direction,
        description: dto.description,
        amount: dto.amount,
        status: dto.status,
        ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
        ...(dto.dueDate ? { dueDate: dto.dueDate } : {}),
        ...(paidAt ? { paidAt } : {}),
        ...(dto.method ? { method: dto.method } : {}),
        ...(dto.notes ? { notes: dto.notes } : {}),
        createdById: userId || null,
      } as never,
    });
    await this.audit.write({
      action: 'FINANCE_TRANSACTION_SAVED',
      entityType: 'financial_transaction',
      entityId: transaction.id,
      after: { description: dto.description, amount: dto.amount, direction: dto.direction },
    });
    return { id: transaction.id };
  }

  async updateTransaction(id: string, dto: UpdateTransactionDto) {
    const existing = await this.db.financialTransaction.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Transação não encontrada.' });
    }
    if (dto.categoryId) {
      const category = await this.db.financialCategory.findFirst({ where: { id: dto.categoryId } });
      if (!category) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Categoria não encontrada.' });
    }
    const paidAt =
      dto.paidAt !== undefined
        ? dto.paidAt
        : dto.status === 'PAID' && !existing.paidAt
          ? new Date()
          : undefined;
    const status = dto.status ?? (paidAt ? 'PAID' : undefined);
    await this.db.financialTransaction.update({
      where: { id },
      data: {
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate } : {}),
        ...(paidAt !== undefined ? { paidAt } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(dto.method !== undefined ? { method: dto.method } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      } as never,
    });
    await this.audit.write({
      action: 'FINANCE_TRANSACTION_SAVED',
      entityType: 'financial_transaction',
      entityId: id,
      after: dto as Record<string, unknown>,
    });
    return { id };
  }

  async removeTransaction(id: string) {
    const existing = await this.db.financialTransaction.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Transação não encontrada.' });
    }
    if (existing.status === 'PAID') {
      throw new ConflictException({
        code: 'TRANSACTION_PAID',
        message: 'Transação paga não pode ser removida.',
      });
    }
    await this.db.financialTransaction.delete({ where: { id } });
    await this.audit.write({
      action: 'FINANCE_TRANSACTION_DELETED',
      entityType: 'financial_transaction',
      entityId: id,
      before: { description: existing.description, amount: Number(existing.amount) },
    });
    return { ok: true };
  }

  async summary(query: SummaryQueryDto) {
    const dateFilter = {
      ...(query.from || query.to
        ? {
            OR: [
              ...(query.from ? [{ paidAt: { gte: query.from } }] : []),
              ...(query.from ? [{ dueDate: { gte: query.from }, paidAt: null }] : []),
              ...(query.to ? [{ paidAt: { lte: query.to } }] : []),
              ...(query.to ? [{ dueDate: { lte: query.to }, paidAt: null }] : []),
            ],
          }
        : {}),
    };

    const [incomePaid, expensePaid, pendingIncome, pendingExpense, byCategory] = await Promise.all([
      this.db.financialTransaction.aggregate({
        where: { direction: 'INCOME', status: 'PAID', ...dateFilter },
        _sum: { amount: true },
      }),
      this.db.financialTransaction.aggregate({
        where: { direction: 'EXPENSE', status: 'PAID', ...dateFilter },
        _sum: { amount: true },
      }),
      this.db.financialTransaction.aggregate({
        where: { direction: 'INCOME', status: 'PENDING', ...dateFilter },
        _sum: { amount: true },
      }),
      this.db.financialTransaction.aggregate({
        where: { direction: 'EXPENSE', status: 'PENDING', ...dateFilter },
        _sum: { amount: true },
      }),
      this.db.financialTransaction.groupBy({
        by: ['categoryId', 'direction'],
        where: { categoryId: { not: null }, ...dateFilter },
        _sum: { amount: true },
      }),
    ]);

    const categoryIds = byCategory.map((row) => row.categoryId).filter((id): id is string => !!id);
    const categories = categoryIds.length
      ? await this.db.financialCategory.findMany({ where: { id: { in: categoryIds } } })
      : [];
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

    const incomeTotal = Number(incomePaid._sum.amount ?? 0);
    const expenseTotal = Number(expensePaid._sum.amount ?? 0);
    return {
      incomePaid: incomeTotal,
      expensePaid: expenseTotal,
      balance: Math.round((incomeTotal - expenseTotal) * 100) / 100,
      pendingIncome: Number(pendingIncome._sum.amount ?? 0),
      pendingExpense: Number(pendingExpense._sum.amount ?? 0),
      byCategory: byCategory.map((row) => ({
        categoryId: row.categoryId,
        name: row.categoryId ? (categoryNames.get(row.categoryId) ?? 'Sem nome') : 'Sem nome',
        direction: row.direction,
        total: Number(row._sum.amount ?? 0),
      })),
    };
  }
}
