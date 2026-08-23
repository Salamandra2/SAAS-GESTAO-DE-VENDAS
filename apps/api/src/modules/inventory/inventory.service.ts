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
  CreateInventoryItemDto,
  ListInventoryQueryDto,
  ListMovementsQueryDto,
  MovementDto,
  UpdateInventoryItemDto,
} from './inventory.schemas';

function stockStatus(currentQty: number, minQty: number | null): 'OK' | 'LOW' | 'OUT' {
  if (currentQty <= 0) return 'OUT';
  if (minQty !== null && currentQty <= minQty) return 'LOW';
  return 'OK';
}

@Injectable()
export class InventoryService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListInventoryQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { sku: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    };

    const [items, total] = await Promise.all([
      this.db.inventoryItem.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.db.inventoryItem.count({ where }),
    ]);

    return buildPaginated(
      items.map((item) => this.toDto(item)),
      total,
      pagination,
    );
  }

  async create(dto: CreateInventoryItemDto) {
    if (dto.sku) await this.assertSkuFree(dto.sku);
    try {
      const item = await this.db.inventoryItem.create({
        data: {
          kind: dto.kind,
          name: dto.name,
          unit: dto.unit,
          currentQty: dto.currentQty,
          minQty: dto.minQty ?? null,
          maxQty: dto.maxQty ?? null,
          unitCost: dto.unitCost ?? null,
          supplierId: dto.supplierId ?? null,
          perishable: dto.perishable,
          shelfLifeDays: dto.shelfLifeDays ?? null,
          notes: dto.notes || null,
          ...(dto.sku ? { sku: dto.sku } : {}),
        } as never,
      });
      if (dto.currentQty !== 0) {
        await this.db.inventoryMovement.create({
          data: {
            itemId: item.id,
            type: 'IN',
            qty: dto.currentQty,
            unitCost: dto.unitCost ?? null,
            refType: 'INITIAL',
            reason: 'Stock inicial',
          } as never,
        });
      }
      await this.audit.write({
        action: 'INVENTORY_ITEM_CREATED',
        entityType: 'inventory_item',
        entityId: item.id,
        after: { name: item.name, unit: item.unit, currentQty: Number(item.currentQty) },
      });
      return this.toDto(item);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({ code: 'SKU_TAKEN', message: `O SKU "${dto.sku}" ja esta em uso.` });
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateInventoryItemDto) {
    const item = await this.findOrFail(id);
    if (dto.sku && dto.sku !== item.sku) await this.assertSkuFree(dto.sku);
    try {
      const updated = await this.db.inventoryItem.update({
        where: { id },
        data: {
          ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.sku !== undefined ? { sku: dto.sku || null } : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
          ...(dto.minQty !== undefined ? { minQty: dto.minQty } : {}),
          ...(dto.maxQty !== undefined ? { maxQty: dto.maxQty } : {}),
          ...(dto.unitCost !== undefined ? { unitCost: dto.unitCost } : {}),
          ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
          ...(dto.perishable !== undefined ? { perishable: dto.perishable } : {}),
          ...(dto.shelfLifeDays !== undefined ? { shelfLifeDays: dto.shelfLifeDays } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes || null } : {}),
        },
      });
      await this.audit.write({
        action: 'INVENTORY_ITEM_UPDATED',
        entityType: 'inventory_item',
        entityId: id,
        before: { name: item.name, active: item.active },
        after: { name: updated.name, active: updated.active },
      });
      return this.toDto(updated);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({ code: 'SKU_TAKEN', message: `O SKU "${dto.sku}" ja esta em uso.` });
      }
      throw error;
    }
  }

  async remove(id: string) {
    const item = await this.findOrFail(id);
    const usedInRecipes = await this.db.recipeItem.count({ where: { ingredientId: id } });
    if (usedInRecipes > 0) {
      throw new ConflictException({
        code: 'ITEM_USED_IN_RECIPES',
        message: `O insumo e usado em ${usedInRecipes} ficha(s) tecnica(s). Remova das receitas primeiro.`,
      });
    }
    await this.db.inventoryItem.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await this.audit.write({
      action: 'INVENTORY_ITEM_DELETED',
      entityType: 'inventory_item',
      entityId: id,
      before: { name: item.name },
    });
    return { id, deleted: true };
  }

  async alerts() {
    const items = await this.db.inventoryItem.findMany({
      where: { deletedAt: null, active: true, minQty: { not: null } },
      orderBy: [{ currentQty: 'asc' }],
    });
    return items
      .map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit as string,
        currentQty: Number(item.currentQty),
        minQty: Number(item.minQty),
        maxQty: item.maxQty !== null ? Number(item.maxQty) : null,
        status: stockStatus(Number(item.currentQty), Number(item.minQty)),
        suggestedQty:
          item.maxQty !== null
            ? Math.max(0, Math.round((Number(item.maxQty) - Number(item.currentQty)) * 1000) / 1000)
            : Math.round((Number(item.minQty) * 2 - Number(item.currentQty)) * 1000) / 1000,
      }))
      .filter((item) => item.status !== 'OK');
  }

  async movements(query: ListMovementsQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = { ...(query.itemId ? { itemId: query.itemId } : {}) };
    const [movements, total] = await Promise.all([
      this.db.inventoryMovement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
        include: { item: { select: { name: true, unit: true } }, user: { select: { name: true } } },
      }),
      this.db.inventoryMovement.count({ where }),
    ]);
    return buildPaginated(
      movements.map((movement) => ({
        id: movement.id,
        itemId: movement.itemId,
        itemName: movement.item.name,
        unit: movement.item.unit as string,
        type: movement.type as string,
        qty: Number(movement.qty),
        unitCost: movement.unitCost !== null ? Number(movement.unitCost) : null,
        refType: movement.refType,
        refId: movement.refId,
        reason: movement.reason,
        userName: movement.user?.name ?? null,
        createdAt: movement.createdAt.toISOString(),
      })),
      total,
      pagination,
    );
  }

  async registerMovement(userId: string, itemId: string, dto: MovementDto) {
    const result = await this.db.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findFirst({ where: { id: itemId } });
      if (!item || item.deletedAt) {
        throw new NotFoundException({ code: 'ITEM_NOT_FOUND', message: 'Insumo nao encontrado.' });
      }
      const current = Number(item.currentQty);

      let delta: number;
      let newCost = item.unitCost !== null ? Number(item.unitCost) : null;
      if (dto.type === 'ADJUSTMENT') {
        delta = Math.round(((dto.countedQty ?? 0) - current) * 1000) / 1000;
      } else if (dto.type === 'IN') {
        const inQty = dto.qty as number;
        delta = inQty;
        if (dto.unitCost !== undefined && newCost !== null) {
          const totalValue = current * newCost + inQty * dto.unitCost;
          const totalQty = current + inQty;
          newCost = totalQty > 0 ? Math.round((totalValue / totalQty) * 100) / 100 : dto.unitCost;
        } else if (dto.unitCost !== undefined) {
          newCost = dto.unitCost;
        }
      } else {
        delta = -dto.qty!;
      }

      if (delta === 0 && dto.type === 'ADJUSTMENT') {
        const unchanged = await tx.inventoryItem.findFirst({ where: { id: itemId } });
        return {
          item: unchanged ?? item,
          delta,
          movementId: null as string | null,
        };
      }

      const [updated] = await Promise.all([
        tx.inventoryItem.update({
          where: { id: itemId },
          data: {
            currentQty: { increment: delta },
            ...(newCost !== null ? { unitCost: newCost } : {}),
          },
        }),
        tx.inventoryMovement.create({
          data: {
            itemId,
            type: dto.type,
            qty: Math.abs(Math.round(delta * 1000) / 1000),
            unitCost: dto.type === 'IN' ? (dto.unitCost ?? null) : null,
            reason: dto.reason ?? null,
            userId,
          } as never,
        }),
      ]);
      const last = await tx.inventoryMovement.findFirst({
        where: { itemId },
        orderBy: { id: 'desc' },
        select: { id: true },
      });
      return { item: updated, delta, movementId: last?.id ?? null };
    });

    await this.audit.write(
      {
        action: 'INVENTORY_MOVEMENT',
        entityType: 'inventory_item',
        entityId: itemId,
        after: {
          type: dto.type,
          delta: result.delta,
          newQty: Number(result.item.currentQty),
          reason: dto.reason ?? null,
        },
      },
      { userId },
    );

    return {
      id: result.item.id,
      name: result.item.name,
      unit: result.item.unit as string,
      currentQty: Number(result.item.currentQty),
      minQty: result.item.minQty !== null ? Number(result.item.minQty) : null,
      maxQty: result.item.maxQty !== null ? Number(result.item.maxQty) : null,
      unitCost: result.item.unitCost !== null ? Number(result.item.unitCost) : null,
      status: stockStatus(Number(result.item.currentQty), result.item.minQty !== null ? Number(result.item.minQty) : null),
      delta: result.delta,
      movementId: result.movementId,
    };
  }

  private async findOrFail(id: string) {
    const item = await this.db.inventoryItem.findFirst({ where: { id } });
    if (!item || item.deletedAt) {
      throw new NotFoundException({ code: 'ITEM_NOT_FOUND', message: 'Insumo nao encontrado.' });
    }
    return item;
  }

  private async assertSkuFree(sku: string) {
    const existing = await this.db.inventoryItem.findFirst({ where: { sku } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException({ code: 'SKU_TAKEN', message: `O SKU "${sku}" ja esta em uso.` });
    }
  }

  private toDto(item: {
    id: string;
    kind: string;
    name: string;
    sku: string | null;
    unit: string;
    currentQty: unknown;
    minQty: unknown;
    maxQty: unknown;
    unitCost: unknown;
    perishable: boolean;
    shelfLifeDays: number | null;
    active: boolean;
    notes: string | null;
  }) {
    const currentQty = Number(item.currentQty);
    const minQty = item.minQty !== null ? Number(item.minQty) : null;
    return {
      id: item.id,
      kind: item.kind,
      name: item.name,
      sku: item.sku,
      unit: item.unit,
      currentQty,
      minQty,
      maxQty: item.maxQty !== null ? Number(item.maxQty) : null,
      unitCost: item.unitCost !== null ? Number(item.unitCost) : null,
      perishable: item.perishable,
      shelfLifeDays: item.shelfLifeDays,
      active: item.active,
      notes: item.notes,
      status: stockStatus(currentQty, minQty),
    };
  }
}
