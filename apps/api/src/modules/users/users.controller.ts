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
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { UsersService } from './users.service';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from './users.schemas';

@Controller('users')
@RequirePermissions('users.manage')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async list(@Query(new ZodValidationPipe(listUsersQuerySchema)) query: { page: number; perPage: number; search?: string }) {
    return this.usersService.list(query);
  }

  @Post()
  async create(@Body(new ZodValidationPipe(createUserSchema)) dto: unknown) {
    return this.usersService.create(dto as never);
  }

  @Patch(':id')
  async update(@Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(updateUserSchema)) dto: unknown) {
    return this.usersService.update(id, dto as never);
  }

  @Delete(':id')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.usersService.remove(id);
  }
}
