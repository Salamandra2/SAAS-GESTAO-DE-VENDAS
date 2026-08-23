import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CustomersService } from './customers.service';
import { DeliveryService } from '../delivery/delivery.service';
import {
  createAddressSchema,
  createCustomerSchema,
  listCustomersQuerySchema,
  updateAddressSchema,
  updateCustomerSchema,
} from './customers.schemas';
import type {
  CreateAddressDto,
  CreateCustomerDto,
  ListCustomersQueryDto,
  UpdateAddressDto,
  UpdateCustomerDto,
} from './customers.schemas';
import { createZoneSchema, updateZoneSchema } from '../delivery/delivery.schemas';
import type { CreateZoneDto, UpdateZoneDto } from '../delivery/delivery.schemas';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermissions('customers.view')
  async list() {
    const query = listCustomersQuerySchema.parse({});
    return this.customers.list(query as ListCustomersQueryDto);
  }

  @Get(':id')
  @RequirePermissions('customers.view')
  getById(@Param('id') id: string) {
    return this.customers.getById(id);
  }

  @Post()
  @RequirePermissions('customers.manage')
  create(@Body(new ZodValidationPipe(createCustomerSchema)) dto: CreateCustomerDto) {
    return this.customers.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('customers.manage')
  update(@Param('id') id: string, @Body(new ZodValidationPipe(updateCustomerSchema)) dto: UpdateCustomerDto) {
    return this.customers.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('customers.manage')
  remove(@Param('id') id: string) {
    return this.customers.remove(id);
  }

  @Post(':id/addresses')
  @RequirePermissions('customers.manage')
  createAddress(
    @Param('id') customerId: string,
    @Body(new ZodValidationPipe(createAddressSchema)) dto: CreateAddressDto,
  ) {
    return this.customers.createAddress(customerId, dto);
  }

  @Patch('addresses/:addressId')
  @RequirePermissions('customers.manage')
  updateAddress(
    @Param('addressId') addressId: string,
    @Body(new ZodValidationPipe(updateAddressSchema)) dto: UpdateAddressDto,
  ) {
    return this.customers.updateAddress(addressId, dto);
  }

  @Delete('addresses/:addressId')
  @RequirePermissions('customers.manage')
  removeAddress(@Param('addressId') addressId: string) {
    return this.customers.removeAddress(addressId);
  }
}

@Controller('delivery/zones')
export class DeliveryZonesController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get()
  @RequirePermissions('customers.view')
  async listZones() {
    const zones = await this.delivery.listZones();
    return { data: zones };
  }

  @Post()
  @RequirePermissions('delivery.manage')
  createZone(@Body(new ZodValidationPipe(createZoneSchema)) dto: CreateZoneDto) {
    return this.delivery.createZone(dto);
  }

  @Patch(':id')
  @RequirePermissions('delivery.manage')
  updateZone(@Param('id') id: string, @Body(new ZodValidationPipe(updateZoneSchema)) dto: UpdateZoneDto) {
    return this.delivery.updateZone(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('delivery.manage')
  removeZone(@Param('id') id: string) {
    return this.delivery.removeZone(id);
  }
}
