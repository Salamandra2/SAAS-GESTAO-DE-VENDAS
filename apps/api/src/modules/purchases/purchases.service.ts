import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import { buildPaginated, normalizePagination } from '../../common/utils/pagination';
import type {
  CreatePurchaseDto,
  CreateSupplierDto,
  ListPurchasesQueryDto,
  ListSuppliersQueryDto,
  UpdatePurchaseDto,
  UpdateSupplierDto,
} from './purchases.schemas';

const r2 = (value: number) => Math.round(value * 100) / 100;

@Injectable()
export class PurchasesService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  // ── Fornecedores ─────────────────────────────

  async listSuppliers(query: ListSuppliersQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      deletedAt: null,
      ...(query.active !== undefined ? { active: query.active } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { taxId: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [suppliers, total] = await Promise.all([
      this.db.supplier.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.db.supplier.count({ where }),
    ]);
    return buildPaginated(suppliers.map((supplier) => this.supplierToDto(supplier)), total, pagination);
  }

  async createSupplier(dto: CreateSupplierDto) {
    const supplier = await this.db.supplier.create({
      data: {
        name: dto.name,
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        address: dto.address ?? null,
        taxId: dto.taxId ?? null,
        notes: dto.notes ?? null,
      } as never,
    });
    await this.audit.write({
      action: 'SUPPLIER_CREATED',
      entityType: 'supplier',
      entityId: supplier.id,
      after: { name: supplier.name },
    });
    return this.supplierToDto(supplier);
  }

  async updateSupplier(id: string, dto: UpdateSupplierDto) {
    await this.findSupplierOrFail(id);
    const updated = await this.db.supplier.update({ where: { id }, data: dto as never });
    await this.audit.write({
      action: 'SUPPLIER_UPDATED',
      entityType: 'supplier',
      entityId: id,
      after: { name: updated.name, active: updated.active },
    });
    return this.supplierToDto(updated);
  }

  async removeSupplier(id: string) {
    await this.findSupplierOrFail(id);
    const [ordersInUse, itemsInUse] = await Promise.all([
      this.db.purchaseOrder.count({ where: { supplierId: id } }),
      this.db.inventoryItem.count({ where: { supplierId: id, deletedAt: null } }),
    ]);
    if (ordersInUse > 0 || itemsInUse > 0) {
      throw new ConflictException({
        code: 'SUPPLIER_IN_USE',
        message: `Fornecedor em uso por ${ordersInUse} pedido(s) de compra e ${itemsInUse} insumo(s).`,
      });
    }
    await this.db.supplier.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await this.audit.write({
      action: 'SUPPLIER_DELETED',
      entityType: 'supplier',
      entityId: id,
    });
    return { id, deleted: true };
  }

  // ── Pedidos de compra ────────────────────────

  async listPurchases(query: ListPurchasesQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    };
    const [orders, total] = await Promise.all([
      this.db.purchaseOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
        include: {
          supplier: { select: { name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.db.purchaseOrder.count({ where }),
    ]);
    return buildPaginated(
      orders.map((order) => ({
        id: order.id,
        supplierId: order.supplierId,
        supplierName: order.supplier.name,
        status: order.status as string,
        total: Number(order.total),
        notes: order.notes,
        itemCount: order._count.items,
        receivedAt: order.receivedAt?.toISOString() ?? null,
        createdAt: order.createdAt.toISOString(),
      })),
      total,
      pagination,
    );
  }

  async getPurchaseById(id: string) {
    return this.findPurchaseOrFail(id);
  }

  async createPurchase(userId: string, dto: CreatePurchaseDto) {
    const supplier = await this.findSupplierOrFail(dto.supplierId);
    const ingredients = await this.assertIngredients(dto.items.map((item) => item.ingredientId));

    const total = r2(
      dto.items.reduce((sum, item) => sum + item.qty * item.unitCost, 0),
    );

    const order = await this.db.purchaseOrder.create({
      data: {
        supplierId: supplier.id,
        status: 'DRAFT',
        total,
        notes: dto.notes ?? null,
        createdById: userId,
        items: {
          create: dto.items.map((item) => ({
            ingredientId: item.ingredientId,
            qty: item.qty,
            unitCost: item.unitCost,
          })),
        },
      } as never,
      include: this.purchaseInclude(),
    });

    await this.audit.write(
      {
        action: 'PURCHASE_CREATED',
        entityType: 'purchase_order',
        entityId: order.id,
        after: { supplier: supplier.name, total, itemCount: dto.items.length },
      },
      { userId },
    );
    return this.purchaseToDto(order);
  }

  async updatePurchase(id: string, dto: UpdatePurchaseDto) {
    const found = await this.db.purchaseOrder.findFirst({ where: { id } });
    if (!found) throw new NotFoundException({ code: 'PURCHASE_NOT_FOUND', message: 'Pedido de compra não encontrado.' });
    if (found.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Só pedidos em RASCUNHO podem ser editados (atual: ${found.status}).`,
      });
    }

    let total = Number(found.total);
    const data: Record<string, unknown> = {};
    if (dto.supplierId !== undefined) {
      await this.findSupplierOrFail(dto.supplierId);
      data.supplierId = dto.supplierId;
    }
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.items) {
      await this.assertIngredients(dto.items.map((item) => item.ingredientId));
      total = r2(dto.items.reduce((sum, item) => sum + item.qty * item.unitCost, 0));
      data.total = total;
      data.items = {
        deleteMany: {},
        create: dto.items.map((item) => ({
          ingredientId: item.ingredientId,
          qty: item.qty,
          unitCost: item.unitCost,
        })),
      };
    }

    const order = await this.db.purchaseOrder.update({
      where: { id },
      data: data as never,
      include: this.purchaseInclude(),
    });
    await this.audit.write({
      action: 'PURCHASE_UPDATED',
      entityType: 'purchase_order',
      entityId: id,
      after: { total, status: order.status },
    });
    return this.purchaseToDto(order);
  }

  async sendPurchase(id: string, userId: string) {
    return this.transition(id, userId, ['DRAFT'], 'SENT', 'PURCHASE_SENT');
  }

  async cancelPurchase(id: string, userId: string) {
    return this.transition(id, userId, ['DRAFT', 'SENT'], 'CANCELLED', 'PURCHASE_CANCELLED');
  }

  async receivePurchase(id: string, userId: string) {
    const found = await this.db.purchaseOrder.findFirst({
      where: { id },
      include: { items: true },
    });
    if (!found) throw new NotFoundException({ code: 'PURCHASE_NOT_FOUND', message: 'Pedido de compra não encontrado.' });
    if (!['DRAFT', 'SENT'].includes(found.status)) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Pedido já está ${found.status}.`,
      });
    }

    const order = await this.db.$transaction(async (tx) => {
      for (const item of found.items) {
        const ingredient = await tx.inventoryItem.findFirst({ where: { id: item.ingredientId } });
        if (!ingredient || ingredient.deletedAt) {
          throw new NotFoundException({
            code: 'INGREDIENT_NOT_FOUND',
            message: `Insumo ${item.ingredientId} indisponível.`,
          });
        }
        const current = Number(ingredient.currentQty);
        const incomingQty = Number(item.qty);
        const incomingCost = Number(item.unitCost);
        const oldCost = ingredient.unitCost !== null ? Number(ingredient.unitCost) : null;

        let newCost = oldCost;
        if (oldCost !== null) {
          const totalValue = current * oldCost + incomingQty * incomingCost;
          const totalQty = current + incomingQty;
          newCost = totalQty > 0 ? r2(totalValue / totalQty) : incomingCost;
        } else {
          newCost = incomingCost;
        }

        await tx.inventoryItem.update({
          where: { id: ingredient.id },
          data: {
            currentQty: { increment: incomingQty },
            unitCost: newCost,
          },
        });
        await tx.inventoryMovement.create({
          data: {
            itemId: ingredient.id,
            type: 'IN',
            qty: incomingQty,
            unitCost: incomingCost,
            refType: 'PURCHASE',
            refId: found.id,
            reason: 'Recebimento de compra',
            userId,
          } as never,
        });
        await tx.purchaseOrderItem.update({
          where: { id: item.id },
          data: { receivedQty: incomingQty },
        });
      }

      return tx.purchaseOrder.update({
        where: { id: found.id },
        data: { status: 'RECEIVED', receivedAt: new Date() },
        include: this.purchaseInclude(),
      });
    });

    await this.audit.write(
      {
        action: 'PURCHASE_RECEIVED',
        entityType: 'purchase_order',
        entityId: found.id,
        after: { total: Number(order.total), itemCount: order.items.length },
      },
      { userId },
    );
    return this.purchaseToDto(order);
  }

  // ── Helpers ──────────────────────────────────

  private purchaseInclude() {
    return {
      supplier: { select: { name: true } },
      items: { include: { ingredient: { select: { name: true, unit: true } } } },
    } as const;
  }

  private async transition(id: string, userId: string, from: string[], to: string, action: string) {
    const found = await this.db.purchaseOrder.findFirst({ where: { id } });
    if (!found) throw new NotFoundException({ code: 'PURCHASE_NOT_FOUND', message: 'Pedido de compra não encontrado.' });
    if (!from.includes(found.status)) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Transição ${found.status} → ${to} inválida.`,
      });
    }
    const order = await this.db.purchaseOrder.update({
      where: { id },
      data: { status: to as never },
      include: this.purchaseInclude(),
    });
    await this.audit.write(
      { action, entityType: 'purchase_order', entityId: id, after: { status: to } },
      { userId },
    );
    return this.purchaseToDto(order);
  }

  private async assertIngredients(ids: string[]) {
    const ingredients = await this.db.inventoryItem.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
    const foundIds = new Set(ingredients.map((ingredient) => ingredient.id));
    const missing = ids.find((id) => !foundIds.has(id));
    if (missing) {
      throw new NotFoundException({ code: 'INGREDIENT_NOT_FOUND', message: 'Insumo não encontrado.' });
    }
    return ingredients;
  }

  private async findSupplierOrFail(id: string) {
    const supplier = await this.db.supplier.findFirst({ where: { id } });
    if (!supplier || supplier.deletedAt || !supplier.active) {
      throw new NotFoundException({ code: 'SUPPLIER_NOT_FOUND', message: 'Fornecedor não encontrado ou inativo.' });
    }
    return supplier;
  }

  private async findPurchaseOrFail(id: string) {
    const order = await this.db.purchaseOrder.findFirst({ where: { id }, include: this.purchaseInclude() });
    if (!order) {
      throw new NotFoundException({ code: 'PURCHASE_NOT_FOUND', message: 'Pedido de compra não encontrado.' });
    }
    return this.purchaseToDto(order);
  }

  private supplierToDto(supplier: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    taxId: string | null;
    notes: string | null;
    active: boolean;
    createdAt: Date;
  }) {
    return {
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      taxId: supplier.taxId,
      notes: supplier.notes,
      active: supplier.active,
      createdAt: supplier.createdAt.toISOString(),
    };
  }

  private purchaseToDto(order: {
    id: string;
    tenantId?: string;
    supplierId: string;
    status: string;
    total: unknown;
    notes: string | null;
    receivedAt: Date | null;
    createdAt: Date;
    supplier: { name: string };
    items: {
      id: string;
      ingredientId: string;
      qty: unknown;
      unitCost: unknown;
      receivedQty: unknown;
      ingredient: { name: string; unit: string };
    }[];
  }) {
    return {
      id: order.id,
      supplierId: order.supplierId,
      supplierName: order.supplier.name,
      status: order.status,
      total: Number(order.total),
      notes: order.notes,
      receivedAt: order.receivedAt?.toISOString() ?? null,
      createdAt: order.createdAt.toISOString(),
      items: order.items.map((item) => ({
        id: item.id,
        ingredientId: item.ingredientId,
        ingredientName: item.ingredient.name,
        unit: item.ingredient.unit,
        qty: Number(item.qty),
        unitCost: Number(item.unitCost),
        lineTotal: r2(Number(item.qty) * Number(item.unitCost)),
        receivedQty: Number(item.receivedQty),
      })),
    };
  }
}
