import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { getRequestContext } from '../../common/context/request-context';
import { AuditService } from '../audit/audit.service';
import type { UpdateTenantDto } from './tenants.schemas';

@Injectable()
export class TenantsService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async getOwn() {
    const tenantId = this.requireTenantId();
    const tenant = await this.db.tenant.findFirst({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true, phone: true, address: true, settings: true },
    });
    if (!tenant) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Empresa não encontrada.' });
    return tenant;
  }

  async updateOwn(dto: UpdateTenantDto) {
    const tenantId = this.requireTenantId();
    const before = await this.db.tenant.findFirst({ where: { id: tenantId } });
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Empresa não encontrada.' });

    const mergedSettings: Prisma.InputJsonValue | undefined =
      dto.settings !== undefined
        ? ({ ...((before.settings as Record<string, unknown>) ?? {}), ...(dto.settings as Record<string, unknown>) } as Prisma.InputJsonValue)
        : undefined;

    const updated = await this.db.tenant.update({
      where: { id: tenantId },
      data: {
        name: dto.name ?? undefined,
        phone: dto.phone ?? undefined,
        address: dto.address ?? undefined,
        settings: mergedSettings ?? undefined,
      },
      select: { id: true, name: true, slug: true, phone: true, address: true, settings: true },
    });

    await this.audit.write({
      action: 'TENANT_UPDATED',
      entityType: 'tenant',
      entityId: tenantId,
      before: { name: before.name, settings: before.settings as Record<string, unknown> },
      after: { name: updated.name, settings: updated.settings as Record<string, unknown> },
    });

    return updated;
  }

  private requireTenantId(): string {
    return getRequestContext()?.tenantId ?? '';
  }
}
