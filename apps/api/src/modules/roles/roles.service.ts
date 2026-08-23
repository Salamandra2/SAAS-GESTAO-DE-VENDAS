import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { buildPaginated, normalizePagination, PaginationQuery } from '../../common/utils/pagination';

@Injectable()
export class RolesService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async list(query: PaginationQuery) {
    const pagination = normalizePagination(query.page, query.perPage);
    const [items, total] = await this.db.$transaction([
      this.db.role.findMany({
        where: { active: true },
        select: { id: true, name: true, description: true, permissions: true },
        orderBy: [{ tenantId: 'asc' }, { name: 'asc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.db.role.count({ where: { active: true } }),
    ]);
    return buildPaginated(items, total, pagination);
  }

  async getById(id: string) {
    const role = await this.db.role.findFirst({
      where: { id },
      select: { id: true, name: true, description: true, permissions: true, tenantId: true },
    });
    if (!role) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Papel não encontrado.' });
    return role;
  }
}
