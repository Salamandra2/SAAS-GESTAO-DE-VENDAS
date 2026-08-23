import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { PRISMA_TOKEN } from './prisma.token';
import type { TenantAwarePrismaClient } from './tenant-extension';

@Injectable()
export class PrismaConnectService implements OnModuleInit {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async onModuleInit(): Promise<void> {
    await this.db.$queryRaw`SELECT 1`;
  }
}
