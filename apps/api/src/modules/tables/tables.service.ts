import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import type {
  CreateTableDto,
  MergeTablesDto,
  TransferTableDto,
  UpdateTableDto,
} from './tables.schemas';
import { OPEN_ORDER_STATUSES } from './tables.schemas';

const OVERRIDE_STATUSES = new Set(['RESERVED', 'AWAITING_PAYMENT']);

@Injectable()
export class TablesService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async list() {
    const tables = await this.db.diningTable.findMany({
      where: { deletedAt: null },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });

    const openOrders = await this.db.order.groupBy({
      by: ['tableId'],
      where: { tableId: { not: null }, status: { in: OPEN_ORDER_STATUSES as never } },
      _count: { _all: true },
      _sum: { total: true },
    });
    const openByTable = new Map(
      openOrders.filter((o) => o.tableId).map((o) => [o.tableId as string, o]),
    );

    return tables.map((table) => {
      const open = openByTable.get(table.id);
      return {
        id: table.id,
        name: table.name,
        seats: table.seats,
        position: table.position,
        status:
          open && table.status !== 'RESERVED' && table.status !== 'AWAITING_PAYMENT'
            ? ('OCCUPIED' as const)
            : table.status,
        openOrdersCount: open?._count._all ?? 0,
        openTotal: Number(open?._sum.total ?? 0),
      };
    });
  }

  async create(dto: CreateTableDto) {
    try {
      const table = await this.db.diningTable.create({
        data: {
          name: dto.name,
          seats: dto.seats,
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          qrToken: crypto.randomUUID(),
        } as never,
      });
      return this.toDto(table, 0, 0);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'TABLE_NAME_TAKEN',
          message: `Já existe uma mesa chamada "${dto.name}".`,
        });
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateTableDto) {
    await this.findOrFail(id);
    try {
      const table = await this.db.diningTable.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.seats !== undefined ? { seats: dto.seats } : {}),
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
      });
      return this.toDto(table, 0, 0);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'TABLE_NAME_TAKEN',
          message: `Já existe uma mesa chamada "${dto.name ?? ''}".`,
        });
      }
      throw error;
    }
  }

  async remove(id: string) {
    await this.findOrFail(id);
    const open = await this.db.order.count({
      where: { tableId: id, status: { in: OPEN_ORDER_STATUSES as never } },
    });
    if (open > 0) {
      throw new ConflictException({
        code: 'TABLE_HAS_OPEN_ORDER',
        message: 'Encerre as comandas abertas antes de remover a mesa.',
      });
    }
    await this.db.diningTable.update({ where: { id }, data: { deletedAt: new Date() } });
    return { id, deleted: true };
  }

  async transfer(id: string, dto: TransferTableDto) {
    if (id === dto.targetTableId) {
      throw new BadRequestException({ code: 'SAME_TABLE', message: 'Mesa de destino igual à origem.' });
    }
    const source = await this.findOrFail(id);
    const target = await this.findOrFail(dto.targetTableId);

    const openOrders = await this.db.order.findMany({
      where: { tableId: id, status: { in: OPEN_ORDER_STATUSES as never } },
    });
    if (openOrders.length === 0) {
      throw new ConflictException({ code: 'TABLE_HAS_NO_OPEN_ORDER', message: `Mesa ${source.name} não possui comanda aberta.` });
    }
    if (openOrders.length > 1) {
      throw new ConflictException({
        code: 'TABLE_MULTIPLE_OPEN_ORDERS',
        message: `Mesa ${source.name} possui ${openOrders.length} comandas. Use a unificação primeiro.`,
      });
    }
    if (target.deletedAt) {
      throw new BadRequestException({ code: 'TABLE_NOT_FOUND', message: 'Mesa de destino não encontrada.' });
    }

    const orderId = openOrders[0].id;
    await this.db.$transaction([
      this.db.order.update({ where: { id: orderId }, data: { tableId: target.id } }),
      this.db.diningTable.update({ where: { id: target.id }, data: { status: 'OCCUPIED' } }),
      this.db.diningTable.update({ where: { id: source.id }, data: { status: 'FREE' } }),
    ]);

    return { orderId, fromTableId: source.id, toTableId: target.id };
  }

  async merge(targetTableId: string, dto: MergeTablesDto) {
    if (targetTableId === dto.sourceTableId) {
      throw new BadRequestException({ code: 'SAME_TABLE', message: 'Mesa de origem igual ao destino.' });
    }
    const primary = await this.findOrFail(targetTableId);
    const secondary = await this.findOrFail(dto.sourceTableId);

    const openOrders = await this.db.order.findMany({
      where: { tableId: secondary.id, status: { in: OPEN_ORDER_STATUSES as never } },
    });
    if (openOrders.length === 0) {
      throw new ConflictException({
        code: 'TABLE_HAS_NO_OPEN_ORDER',
        message: `Mesa ${secondary.name} não possui comanda aberta.`,
      });
    }

    await this.db.$transaction([
      ...openOrders.map((order) =>
        this.db.order.update({ where: { id: order.id }, data: { tableId: primary.id } }),
      ),
      this.db.diningTable.update({ where: { id: primary.id }, data: { status: 'OCCUPIED' } }),
      this.db.diningTable.update({ where: { id: secondary.id }, data: { status: 'FREE' } }),
    ]);

    return {
      primaryTableId: primary.id,
      secondaryTableId: secondary.id,
      movedOrderIds: openOrders.map((order) => order.id),
    };
  }

  private async findOrFail(id: string) {
    const table = await this.db.diningTable.findFirst({ where: { id } });
    if (!table || table.deletedAt) {
      throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'Mesa não encontrada.' });
    }
    return table;
  }

  private toDto(
    table: { id: string; name: string; seats: number; status: string; position: number },
    openOrdersCount: number,
    openTotal: number,
  ) {
    return {
      id: table.id,
      name: table.name,
      seats: table.seats,
      position: table.position,
      status: table.status,
      openOrdersCount,
      openTotal,
    };
  }
}
