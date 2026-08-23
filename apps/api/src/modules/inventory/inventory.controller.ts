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
import { InventoryService } from './inventory.service';
import {
  createInventoryItemSchema,
  listInventoryQuerySchema,
  listMovementsQuerySchema,
  movementSchema,
  updateInventoryItemSchema,
  type CreateInventoryItemDto,
  type ListInventoryQueryDto,
  type ListMovementsQueryDto,
  type MovementDto,
  type UpdateInventoryItemDto,
} from './inventory.schemas';

@Controller()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('inventory/items')
  @RequirePermissions('inventory.view')
  list(@Query(new ZodValidationPipe(listInventoryQuerySchema)) query: ListInventoryQueryDto) {
    return this.inventoryService.list(query);
  }

  @Post('inventory/items')
  @RequirePermissions('inventory.manage')
  create(@Body(new ZodValidationPipe(createInventoryItemSchema)) dto: CreateInventoryItemDto) {
    return this.inventoryService.create(dto);
  }

  @Patch('inventory/items/:id')
  @RequirePermissions('inventory.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateInventoryItemSchema)) dto: UpdateInventoryItemDto,
  ) {
    return this.inventoryService.update(id, dto);
  }

  @Delete('inventory/items/:id')
  @RequirePermissions('inventory.manage')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.inventoryService.remove(id);
  }

  @Get('inventory/alerts')
  @RequirePermissions('inventory.view')
  alerts() {
    return this.inventoryService.alerts();
  }

  @Get('inventory/movements')
  @RequirePermissions('inventory.view')
  movements(@Query(new ZodValidationPipe(listMovementsQuerySchema)) query: ListMovementsQueryDto) {
    return this.inventoryService.movements(query);
  }

  @Post('inventory/items/:id/movements')
  @RequirePermissions('inventory.adjust')
  registerMovement(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(movementSchema)) dto: MovementDto,
  ) {
    return this.inventoryService.registerMovement(userId, id, dto);
  }
}
