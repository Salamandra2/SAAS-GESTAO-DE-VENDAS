import { Global, Module } from '@nestjs/common';
import { createTenantAwareClient } from './tenant-extension';
import { PrismaLifecycleService } from './prisma-lifecycle.service';
import { PrismaConnectService } from './prisma-connect.service';
import { PRISMA_TOKEN } from './prisma.token';

export { PRISMA_TOKEN };

@Global()
@Module({
  providers: [
    {
      provide: PRISMA_TOKEN,
      useFactory: createTenantAwareClient,
    },
    PrismaConnectService,
    PrismaLifecycleService,
  ],
  exports: [PRISMA_TOKEN],
})
export class PrismaModule {}
