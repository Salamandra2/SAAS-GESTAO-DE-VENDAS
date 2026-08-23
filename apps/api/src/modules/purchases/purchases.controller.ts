import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PurchasesService } from './purchases.service';
import {
  createPurchaseSchema,
  createSupplierSchema,
  listPurchasesQuerySchema,
  listSuppliersQuerySchema,
  updatePurchaseSchema,
  updateSupplierSchema,
} from './purchases.schemas';
import type {
  CreatePurchaseDto,
  CreateSupplierDto,
  ListPurchasesQueryDto,
  ListSuppliersQueryDto,
  UpdatePurchaseDto,
  UpdateSupplierDto,
} from './purchases.schemas';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @RequirePermissions('inventory.view')
  list(@Query(new ZodValidationPipe(listSuppliersQuerySchema)) query: ListSuppliersQueryDto) {
    return this.purchases.listSuppliers(query);
  }

  @Post()
  @RequirePermissions('suppliers.manage')
  create(@Body(new ZodValidationPipe(createSupplierSchema)) dto: CreateSupplierDto) {
    return this.purchases.createSupplier(dto);
  }

  @Patch(':id')
  @RequirePermissions('suppliers.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateSupplierSchema)) dto: UpdateSupplierDto,
  ) {
    return this.purchases.updateSupplier(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('suppliers.manage')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.purchases.removeSupplier(id);
  }
}

@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @RequirePermissions('purchases.manage')
  list(@Query(new ZodValidationPipe(listPurchasesQuerySchema)) query: ListPurchasesQueryDto) {
    return this.purchases.listPurchases(query);
  }

  @Get(':id')
  @RequirePermissions('purchases.manage')
  getById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.purchases.getPurchaseById(id);
  }

  @Post()
  @RequirePermissions('purchases.manage')
  create(
    @CurrentUser('sub') userId: string,
    @Body(new ZodValidationPipe(createPurchaseSchema)) dto: CreatePurchaseDto,
  ) {
    return this.purchases.createPurchase(userId, dto);
  }

  @Patch(':id')
  @RequirePermissions('purchases.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updatePurchaseSchema)) dto: UpdatePurchaseDto,
  ) {
    return this.purchases.updatePurchase(id, dto);
  }

  @Post(':id/send')
  @RequirePermissions('purchases.manage')
  send(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.purchases.sendPurchase(id, userId);
  }

  @Post(':id/receive')
  @RequirePermissions('purchases.manage')
  receive(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.purchases.receivePurchase(id, userId);
  }

  @Post(':id/cancel')
  @RequirePermissions('purchases.manage')
  cancel(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.purchases.cancelPurchase(id, userId);
  }
}
