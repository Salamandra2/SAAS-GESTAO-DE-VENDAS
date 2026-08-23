import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { Inject } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';

@Controller('health')
export class HealthController {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient) {}

  @Public()
  @Get()
  async check() {
    let database = 'ok';
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      database = 'degraded';
    }
    return { status: database === 'ok' ? 'ok' : 'degraded', database, uptime: process.uptime() };
  }
}
