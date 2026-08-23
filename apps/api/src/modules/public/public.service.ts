import { Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { getRequestContext, runWithRequestContext } from '../../common/context/request-context';
import { OrdersService } from '../orders/orders.service';
import type { PublicOrderDto } from './public.schemas';

interface MenuTenant {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  settings: unknown;
  status: string;
}

@Injectable()
export class PublicService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly ordersService: OrdersService,
  ) {}

  async getMenu(slug: string, tableToken?: string) {
    const tenant = (await this.db.tenant.findFirst({
      where: { slug, status: 'ACTIVE', deletedAt: null },
      select: { id: true, slug: true, name: true, logoUrl: true, settings: true, status: true },
    })) as MenuTenant | null;
    if (!tenant) {
      throw new NotFoundException({ code: 'MENU_NOT_FOUND', message: 'Cardapio nao encontrado.' });
    }
    const settings = (tenant.settings ?? {}) as { publicMenuEnabled?: boolean };
    if (settings.publicMenuEnabled === false) {
      throw new NotFoundException({ code: 'MENU_DISABLED', message: 'Cardapio indisponivel no momento.' });
    }

    let table: { id: string; name: string } | null = null;
    if (tableToken) {
      const found = await this.db.diningTable.findFirst({
        where: { qrToken: tableToken, deletedAt: null },
        select: { id: true, name: true, tenantId: true },
      });
      if (!found || found.tenantId !== tenant.id) {
        throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'Mesa nao encontrada.' });
      }
      table = { id: found.id, name: found.name };
    }

    const categories = await this.db.category.findMany({
      where: { active: true, deletedAt: null },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        products: {
          where: { active: true, available: true, deletedAt: null },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            description: true,
            imageUrl: true,
            price: true,
            promoPrice: true,
            prepTimeMin: true,
            optionGroups: {
              where: { active: true },
              orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                name: true,
                selection: true,
                required: true,
                minSelect: true,
                maxSelect: true,
                options: {
                  where: { active: true },
                  orderBy: [{ position: 'asc' }],
                  select: { id: true, name: true, extraPrice: true, isDefault: true },
                },
              },
            },
          },
        },
      },
    });

    return {
      tenant: { slug: tenant.slug, name: tenant.name, logoUrl: tenant.logoUrl },
      table,
      categories: categories
        .filter((category) => category.products.length > 0)
        .map((category) => ({
          id: category.id,
          name: category.name,
          products: category.products.map((product) => ({
            id: product.id,
            name: product.name,
            description: product.description,
            imageUrl: product.imageUrl,
            price: Number(product.price),
            promoPrice: product.promoPrice !== null ? Number(product.promoPrice) : null,
            prepTimeMin: product.prepTimeMin,
            optionGroups: product.optionGroups.map((group) => ({
              id: group.id,
              name: group.name,
              selection: group.selection,
              required: group.required,
              minSelect: group.minSelect,
              maxSelect: group.maxSelect,
              options: group.options.map((option) => ({
                id: option.id,
                name: option.name,
                extraPrice: Number(option.extraPrice),
                isDefault: option.isDefault,
              })),
            })),
          })),
        })),
    };
  }

  async createOrder(dto: PublicOrderDto) {
    let resolved = { tenantId: '', tableId: null as string | null };

    if (dto.tableToken && dto.type === 'QR_TABLE') {
      const table = await this.db.diningTable.findFirst({
        where: { qrToken: dto.tableToken, deletedAt: null },
        select: { id: true, tenantId: true, tenant: { select: { status: true, deletedAt: true, settings: true } } },
      });
      if (!table || table.tenant.status !== 'ACTIVE' || table.tenant.deletedAt) {
        throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'Mesa nao encontrada.' });
      }
      const settings = ((table.tenant.settings ?? {}) as { publicMenuEnabled?: boolean });
      if (settings.publicMenuEnabled === false) {
        throw new UnprocessableEntityException({
          code: 'MENU_DISABLED',
          message: 'Pedidos digitais desativados.',
        });
      }
      resolved = { tenantId: table.tenantId, tableId: table.id };
    } else {
      const tenant = await this.db.tenant.findFirst({
        where: { slug: dto.slug ?? '', status: 'ACTIVE', deletedAt: null },
        select: { id: true, settings: true },
      });
      if (!tenant) throw new NotFoundException({ code: 'MENU_NOT_FOUND', message: 'Cardapio nao encontrado.' });
      const settings = (tenant.settings ?? {}) as { publicMenuEnabled?: boolean };
      if (settings.publicMenuEnabled === false) {
        throw new UnprocessableEntityException({ code: 'MENU_DISABLED', message: 'Pedidos digitais desativados.' });
      }
      resolved = { tenantId: tenant.id, tableId: null };
    }

    const parentCtx = getRequestContext();
    return runWithRequestContext(
      {
        ...(parentCtx ?? { requestId: `public-${Date.now()}` }),
        tenantId: resolved.tenantId,
      },
      async () =>
        this.ordersService.create(
          { userId: '', permissions: [] },
          {
            type: dto.type === 'QR_TABLE' ? 'TABLE' : 'TAKEAWAY',
            tableId: resolved.tableId ?? undefined,
            items: dto.items.map((item) => ({
              productId: item.productId,
              qty: item.qty,
              notes: item.notes,
              optionIds: item.optionIds,
            })),
            payments: [],
            customerName: dto.customerName,
            customerPhone: dto.customerPhone,
            notes: dto.notes,
          },
          { source: dto.type === 'QR_TABLE' ? 'QR_TABLE' : 'DIGITAL_MENU' },
        ),
    );
  }
}
