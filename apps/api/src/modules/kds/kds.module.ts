import { Module } from '@nestjs/common';
import { KdsController } from './kds.controller';
import { OrdersModule } from '../orders/orders.module';

@Module({
  imports: [OrdersModule],
  controllers: [KdsController],
})
export class KdsModule {}
