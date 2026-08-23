import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OrdersService } from './orders.service';
import { assignCourierSchema } from '../delivery/delivery.schemas';
import type { AssignCourierDto } from '../delivery/delivery.schemas';
import {
  addItemsSchema,
  cancelOrderSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  payOrderSchema,
  updateStatusSchema,
  type AddItemsDto,
  type CancelOrderDto,
  type CreateOrderDto,
  type ListOrdersQueryDto,
  type PayOrderDto,
  type UpdateStatusDto,
} from './orders.schemas';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('orders')
  @RequirePermissions('orders.create')
  create(
    @CurrentUser() user: { sub: string; permissions: string[] },
    @Body(new ZodValidationPipe(createOrderSchema)) dto: CreateOrderDto,
  ) {
    return this.ordersService.create({ userId: user.sub, permissions: user.permissions }, dto);
  }

  @Get('orders')
  @RequirePermissions('orders.view')
  list(@Query(new ZodValidationPipe(listOrdersQuerySchema)) query: ListOrdersQueryDto) {
    return this.ordersService.list(query);
  }

  @Get('orders/:id')
  @RequirePermissions('orders.view')
  getById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.ordersService.getById(id);
  }

  @Patch('orders/:id/cancel')
  @RequirePermissions('orders.cancel')
  cancel(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(cancelOrderSchema)) dto: CancelOrderDto,
  ) {
    return this.ordersService.cancel(userId, id, dto.reason);
  }

  @Patch('orders/:id/status')
  @RequirePermissions('orders.edit_items')
  updateStatus(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateStatusSchema)) dto: UpdateStatusDto,
  ) {
    return this.ordersService.updateStatus(userId, id, dto);
  }

  @Post('orders/:id/items')
  @RequirePermissions('orders.edit_items')
  addItems(
    @CurrentUser() user: { sub: string; permissions: string[] },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(addItemsSchema)) dto: AddItemsDto,
  ) {
    return this.ordersService.addItems({ userId: user.sub, permissions: user.permissions }, id, dto);
  }

  @Post('orders/:id/payments')
  @RequirePermissions('pos.use')
  pay(
    @CurrentUser() user: { sub: string; permissions: string[] },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(payOrderSchema)) dto: PayOrderDto,
  ) {
    return this.ordersService.pay({ userId: user.sub, permissions: user.permissions }, id, dto);
  }

  @Patch('orders/:id/courier')
  @RequirePermissions('delivery.manage')
  assignCourier(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(assignCourierSchema)) dto: AssignCourierDto,
  ) {
    return this.ordersService.assignCourier(userId, id, dto.courierId);
  }

  @Get('pos/products')
  @RequirePermissions('pos.use')
  posProducts(@Query('search') search?: string, @Query('categoryId') categoryId?: string) {
    return this.ordersService.posProducts(search?.trim() || undefined, categoryId || undefined);
  }
}
