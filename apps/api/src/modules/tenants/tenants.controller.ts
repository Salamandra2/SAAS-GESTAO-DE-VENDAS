import { Body, Controller, Get, Patch } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { TenantsService } from './tenants.service';
import { updateTenantSchema } from './tenants.schemas';

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('me')
  async getOwn() {
    return this.tenantsService.getOwn();
  }

  @Patch('me')
  @RequirePermissions('settings.manage')
  async updateOwn(@Body(new ZodValidationPipe(updateTenantSchema)) dto: unknown) {
    return this.tenantsService.updateOwn(dto as never);
  }
}
