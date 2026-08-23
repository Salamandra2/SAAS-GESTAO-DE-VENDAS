import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { TablesService } from './tables.service';
import {
  createTableSchema,
  mergeTablesSchema,
  transferTableSchema,
  updateTableSchema,
  type CreateTableDto,
  type MergeTablesDto,
  type TransferTableDto,
  type UpdateTableDto,
} from './tables.schemas';

@Controller('tables')
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  @RequirePermissions('orders.view')
  list() {
    return this.tablesService.list();
  }

  @Post()
  @RequirePermissions('tables.manage')
  create(@Body(new ZodValidationPipe(createTableSchema)) dto: CreateTableDto) {
    return this.tablesService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('tables.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateTableSchema)) dto: UpdateTableDto,
  ) {
    return this.tablesService.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('tables.manage')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.tablesService.remove(id);
  }

  @Post(':id/transfer')
  @RequirePermissions('tables.transfer_split')
  transfer(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(transferTableSchema)) dto: TransferTableDto,
  ) {
    return this.tablesService.transfer(id, dto);
  }

  @Post(':id/merge')
  @RequirePermissions('tables.transfer_split')
  merge(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(mergeTablesSchema)) dto: MergeTablesDto,
  ) {
    return this.tablesService.merge(id, dto);
  }
}
