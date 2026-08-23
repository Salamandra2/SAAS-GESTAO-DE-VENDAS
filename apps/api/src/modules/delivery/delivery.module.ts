import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { DeliveryZonesController } from '../customers/customers.controller';
import { DeliveryService } from './delivery.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [DeliveryZonesController],
  providers: [DeliveryService],
})
export class DeliveryModule {}
