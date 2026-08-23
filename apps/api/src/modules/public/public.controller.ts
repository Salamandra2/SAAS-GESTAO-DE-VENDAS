import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PublicService } from './public.service';
import { publicOrderSchema, type PublicOrderDto } from './public.schemas';

@Controller('public')
@Public()
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Get('menu')
  getMenu(@Query('slug') slug?: string, @Query('mesa') mesa?: string) {
    return this.publicService.getMenu(slug ?? '', mesa);
  }

  @Post('orders')
  createOrder(@Body(new ZodValidationPipe(publicOrderSchema)) dto: PublicOrderDto) {
    return this.publicService.createOrder(dto);
  }
}
