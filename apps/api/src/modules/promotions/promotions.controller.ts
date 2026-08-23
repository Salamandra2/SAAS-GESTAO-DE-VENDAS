import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PromotionsService } from './promotions.service';
import {
  createCouponSchema,
  createPromotionSchema,
  listPromotionsQuerySchema,
  updateCouponSchema,
  updatePromotionSchema,
} from './promotions.schemas';
import type {
  CreateCouponDto,
  CreatePromotionDto,
  ListPromotionsQueryDto,
  UpdateCouponDto,
  UpdatePromotionDto,
} from './promotions.schemas';

@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  @RequirePermissions('promotions.manage')
  list(@Query(new ZodValidationPipe(listPromotionsQuerySchema)) query: ListPromotionsQueryDto) {
    return this.promotions.list(query);
  }

  @Get(':id')
  @RequirePermissions('promotions.manage')
  getById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.promotions.getById(id);
  }

  @Post()
  @RequirePermissions('promotions.manage')
  create(@Body(new ZodValidationPipe(createPromotionSchema)) dto: CreatePromotionDto) {
    return this.promotions.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('promotions.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updatePromotionSchema)) dto: UpdatePromotionDto,
  ) {
    return this.promotions.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('promotions.manage')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.promotions.remove(id);
  }

  @Post(':id/coupons')
  @RequirePermissions('promotions.manage')
  createCoupon(
    @Param('id', new ParseUUIDPipe()) promotionId: string,
    @Body(new ZodValidationPipe(createCouponSchema)) dto: CreateCouponDto,
  ) {
    return this.promotions.createCoupon(promotionId, dto);
  }

  @Patch('coupons/:couponId')
  @RequirePermissions('promotions.manage')
  updateCoupon(
    @Param('couponId', new ParseUUIDPipe()) couponId: string,
    @Body(new ZodValidationPipe(updateCouponSchema)) dto: UpdateCouponDto,
  ) {
    return this.promotions.updateCoupon(couponId, dto);
  }

  @Delete('coupons/:couponId')
  @RequirePermissions('promotions.manage')
  removeCoupon(@Param('couponId', new ParseUUIDPipe()) couponId: string) {
    return this.promotions.removeCoupon(couponId);
  }
}
