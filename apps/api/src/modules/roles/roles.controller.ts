import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RolesService } from './roles.service';

const listRolesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(50),
});

@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions('users.manage')
  async list(@Query(new ZodValidationPipe(listRolesQuerySchema)) query: { page: number; perPage: number }) {
    return this.rolesService.list(query);
  }

  @Get(':id')
  @RequirePermissions('users.manage')
  async getById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.rolesService.getById(id);
  }
}
