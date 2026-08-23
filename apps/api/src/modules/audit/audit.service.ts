import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { getRequestContext } from '../../common/context/request-context';

export interface AuditInput {
  action: string;
  entityType: string;
  entityId?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async write(input: AuditInput, override?: { tenantId?: string; userId?: string }): Promise<void> {
    try {
      const ctx = getRequestContext();
      const tenantId = override?.tenantId ?? ctx?.tenantId;
      if (!tenantId) return;

      await this.db.auditLog.create({
        data: {
          tenantId,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          before: input.before ? (input.before as Prisma.InputJsonValue) : Prisma.JsonNull,
          after: input.after ? (input.after as Prisma.InputJsonValue) : Prisma.JsonNull,
          ip: ctx?.ip,
          userAgent: ctx?.userAgent,
          userId: override?.userId ?? ctx?.userId,
        },
      });
    } catch (err) {
      console.error('[audit] Falha ao registrar auditoria', err);
    }
  }
}
