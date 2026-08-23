import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { PRISMA_TOKEN } from './prisma.token';
import type { TenantAwarePrismaClient } from './tenant-extension';

@Injectable()
export class PrismaLifecycleService implements OnApplicationShutdown {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.$disconnect();
  }
}
