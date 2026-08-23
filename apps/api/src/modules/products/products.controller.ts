import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ProductsService } from './products.service';
import {
  createCategorySchema,
  createOptionGroupSchema,
  createProductOptionSchema,
  createProductSchema,
  listProductsQuerySchema,
  saveRecipeSchema,
  updateCategorySchema,
  updateOptionGroupSchema,
  updateProductOptionSchema,
  updateProductSchema,
  type CreateCategoryDto,
  type CreateOptionGroupDto,
  type CreateProductDto,
  type CreateProductOptionDto,
  type ListProductsQueryDto,
  type SaveRecipeDto,
  type UpdateCategoryDto,
  type UpdateOptionGroupDto,
  type UpdateProductDto,
  type UpdateProductOptionDto,
} from './products.schemas';

@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('products/categories')
  @RequirePermissions('products.view')
  listCategories() {
    return this.productsService.listCategories();
  }

  @Post('products/categories')
  @RequirePermissions('products.manage')
  createCategory(@Body(new ZodValidationPipe(createCategorySchema)) dto: CreateCategoryDto) {
    return this.productsService.createCategory(dto);
  }

  @Patch('products/categories/:id')
  @RequirePermissions('products.manage')
  updateCategory(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateCategorySchema)) dto: UpdateCategoryDto,
  ) {
    return this.productsService.updateCategory(id, dto);
  }

  @Delete('products/categories/:id')
  @RequirePermissions('products.manage')
  removeCategory(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.productsService.removeCategory(id);
  }

  @Get('products')
  @RequirePermissions('products.view')
  list(@Query(new ZodValidationPipe(listProductsQuerySchema)) query: ListProductsQueryDto) {
    return this.productsService.list(query);
  }

  @Post('products')
  @RequirePermissions('products.manage')
  create(@Body(new ZodValidationPipe(createProductSchema)) dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Patch('products/:id')
  @RequirePermissions('products.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateProductSchema)) dto: UpdateProductDto,
  ) {
    return this.productsService.update(id, dto);
  }

  @Delete('products/:id')
  @RequirePermissions('products.manage')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.productsService.remove(id);
  }

  @Get('products/:id/recipe')
  @RequirePermissions('products.view')
  getRecipe(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.productsService.getRecipe(id);
  }

  @Put('products/:id/recipe')
  @RequirePermissions('products.manage')
  saveRecipe(
    @CurrentUser('sub') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(saveRecipeSchema)) dto: SaveRecipeDto,
  ) {
    return this.productsService.saveRecipe(userId, id, dto);
  }

  @Get('products/:id/options')
  @RequirePermissions('products.view')
  listOptionGroups(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.productsService.listOptionGroups(id);
  }

  @Post('products/:id/options/groups')
  @RequirePermissions('products.manage')
  createOptionGroup(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(createOptionGroupSchema)) dto: CreateOptionGroupDto,
  ) {
    return this.productsService.createOptionGroup(id, dto);
  }

  @Patch('products/options/groups/:groupId')
  @RequirePermissions('products.manage')
  updateOptionGroup(
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body(new ZodValidationPipe(updateOptionGroupSchema)) dto: UpdateOptionGroupDto,
  ) {
    return this.productsService.updateOptionGroup(groupId, dto);
  }

  @Delete('products/options/groups/:groupId')
  @RequirePermissions('products.manage')
  removeOptionGroup(@Param('groupId', new ParseUUIDPipe()) groupId: string) {
    return this.productsService.removeOptionGroup(groupId);
  }

  @Post('products/options/groups/:groupId/options')
  @RequirePermissions('products.manage')
  createProductOption(
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body(new ZodValidationPipe(createProductOptionSchema)) dto: CreateProductOptionDto,
  ) {
    return this.productsService.createProductOption(groupId, dto);
  }

  @Patch('products/options/:optionId')
  @RequirePermissions('products.manage')
  updateProductOption(
    @Param('optionId', new ParseUUIDPipe()) optionId: string,
    @Body(new ZodValidationPipe(updateProductOptionSchema)) dto: UpdateProductOptionDto,
  ) {
    return this.productsService.updateProductOption(optionId, dto);
  }

  @Delete('products/options/:optionId')
  @RequirePermissions('products.manage')
  removeProductOption(@Param('optionId', new ParseUUIDPipe()) optionId: string) {
    return this.productsService.removeProductOption(optionId);
  }
}
