import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OrdersService } from '../orders/orders.service';
import { updateStatusSchema, type UpdateStatusDto } from '../orders/orders.schemas';

@Controller('kds')
export class KdsController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('orders')
  @RequirePermissions('kds.use')
  queue() {
    return this.ordersService.kdsQueue();
  }

  @Patch('orders/:id/status')
  @RequirePermissions('kds.use')
  advance(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateStatusSchema)) dto: UpdateStatusDto,
  ) {
    return this.ordersService.updateStatus(userId, id, dto);
  }
}
