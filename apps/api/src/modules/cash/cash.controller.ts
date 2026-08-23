import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CashService } from './cash.service';
import { closeSessionSchema, movementSchema, openSessionSchema, type CloseSessionDto, type MovementDto, type OpenSessionDto } from './cash.schemas';

@Controller('cash')
export class CashController {
  constructor(private readonly cashService: CashService) {}

  @Post('sessions/open')
  @RequirePermissions('cash.open')
  open(
    @CurrentUser('sub') userId: string,
    @Body(new ZodValidationPipe(openSessionSchema)) dto: OpenSessionDto,
  ) {
    return this.cashService.open(userId, dto);
  }

  @Get('sessions/current')
  @RequirePermissions('cash.view')
  current(@CurrentUser('sub') userId: string) {
    return this.cashService.current(userId).then((session) => session ?? this.throwNoSession());
  }

  @Post('sessions/:id/close')
  @RequirePermissions('cash.close')
  close(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(closeSessionSchema)) dto: CloseSessionDto,
  ) {
    return this.cashService.close(userId, id, dto);
  }

  @Post('sessions/:id/supplies')
  @RequirePermissions('cash.supply')
  supply(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(movementSchema)) dto: MovementDto,
  ) {
    return this.cashService.addMovement(userId, id, 'SUPPLY_IN', dto);
  }

  @Post('sessions/:id/withdrawals')
  @RequirePermissions('cash.withdrawal')
  withdrawal(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(movementSchema)) dto: MovementDto,
  ) {
    return this.cashService.addMovement(userId, id, 'WITHDRAWAL', dto);
  }

  private throwNoSession(): never {
    throw new NotFoundException({ code: 'NO_OPEN_SESSION', message: 'Nenhum caixa aberto.' });
  }
}
