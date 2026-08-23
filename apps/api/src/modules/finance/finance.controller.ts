import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { FinanceService } from './finance.service';
import {
  createCategorySchema,
  createTransactionSchema,
  listTransactionsQuerySchema,
  summaryQuerySchema,
  updateTransactionSchema,
} from './finance.schemas';
import type {
  CreateCategoryDto,
  CreateTransactionDto,
  ListTransactionsQueryDto,
  SummaryQueryDto,
  UpdateTransactionDto,
} from './finance.schemas';

@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('categories')
  @RequirePermissions('finance.view')
  listCategories() {
    return this.finance.listCategories();
  }

  @Post('categories')
  @RequirePermissions('finance.manage')
  createCategory(@Body(new ZodValidationPipe(createCategorySchema)) dto: CreateCategoryDto) {
    return this.finance.createCategory(dto);
  }

  @Delete('categories/:id')
  @RequirePermissions('finance.manage')
  removeCategory(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.finance.removeCategory(id);
  }

  @Get('summary')
  @RequirePermissions('finance.view')
  summary(@Query(new ZodValidationPipe(summaryQuerySchema)) query: SummaryQueryDto) {
    return this.finance.summary(query);
  }

  @Get('transactions')
  @RequirePermissions('finance.view')
  listTransactions(@Query(new ZodValidationPipe(listTransactionsQuerySchema)) query: ListTransactionsQueryDto) {
    return this.finance.listTransactions(query);
  }

  @Post('transactions')
  @RequirePermissions('finance.manage')
  createTransaction(
    @CurrentUser('sub') userId: string,
    @Body(new ZodValidationPipe(createTransactionSchema)) dto: CreateTransactionDto,
  ) {
    return this.finance.createTransaction(userId, dto);
  }

  @Patch('transactions/:id')
  @RequirePermissions('finance.manage')
  updateTransaction(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateTransactionSchema)) dto: UpdateTransactionDto,
  ) {
    return this.finance.updateTransaction(id, dto);
  }

  @Delete('transactions/:id')
  @RequirePermissions('finance.manage')
  removeTransaction(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.finance.removeTransaction(id);
  }
}
