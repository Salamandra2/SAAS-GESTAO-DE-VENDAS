import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import { buildPaginated, normalizePagination } from '../../common/utils/pagination';
import type {
  CreateCategoryDto,
  CreateOptionGroupDto,
  CreateProductDto,
  CreateProductOptionDto,
  ListProductsQueryDto,
  SaveRecipeDto,
  UpdateCategoryDto,
  UpdateOptionGroupDto,
  UpdateProductDto,
  UpdateProductOptionDto,
} from './products.schemas';

@Injectable()
export class ProductsService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async listCategories() {
    const categories = await this.db.category.findMany({
      where: { deletedAt: null },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
    });
    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      position: category.position,
      active: category.active,
      productsCount: category._count.products,
    }));
  }

  async createCategory(dto: CreateCategoryDto) {
    try {
      const category = await this.db.category.create({
        data: {
          name: dto.name,
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        } as never,
      });
      await this.audit.write({
        action: 'CATEGORY_CREATED',
        entityType: 'category',
        entityId: category.id,
        after: { name: category.name },
      });
      return this.categoryToDto(category);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'CATEGORY_NAME_TAKEN',
          message: 'Ja existe uma categoria com esse nome.',
        });
      }
      throw error;
    }
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    const category = await this.findCategoryOrFail(id);
    try {
      const updated = await this.db.category.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
      });
      await this.audit.write({
        action: 'CATEGORY_UPDATED',
        entityType: 'category',
        entityId: id,
        before: { name: category.name, active: category.active },
        after: { name: updated.name, active: updated.active },
      });
      return this.categoryToDto(updated);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'CATEGORY_NAME_TAKEN',
          message: 'Ja existe uma categoria com esse nome.',
        });
      }
      throw error;
    }
  }

  async removeCategory(id: string) {
    await this.findCategoryOrFail(id);
    const products = await this.db.product.count({ where: { categoryId: id, deletedAt: null } });
    if (products > 0) {
      throw new ConflictException({
        code: 'CATEGORY_IN_USE',
        message: `A categoria possui ${products} produto(s). Realoque antes de remover.`,
      });
    }
    await this.db.category.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.write({ action: 'CATEGORY_DELETED', entityType: 'category', entityId: id });
    return { id, deleted: true };
  }

  async list(query: ListProductsQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { sku: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.active !== undefined ? { active: query.active } : {}),
    };

    const [products, total] = await Promise.all([
      this.db.product.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
        include: {
          category: { select: { id: true, name: true } },
          recipe: { include: { _count: { select: { items: true } } } },
        },
      }),
      this.db.product.count({ where }),
    ]);

    return buildPaginated(
      products.map((product) => ({
        id: product.id,
        type: product.type,
        name: product.name,
        description: product.description,
        imageUrl: product.imageUrl,
        price: Number(product.price),
        promoPrice: product.promoPrice !== null ? Number(product.promoPrice) : null,
        sku: product.sku,
        prepTimeMin: product.prepTimeMin,
        trackStock: product.trackStock,
        active: product.active,
        available: product.available,
        category: product.category
          ? { id: product.category.id, name: product.category.name }
          : null,
        recipeItemsCount: product.recipe?._count.items ?? 0,
      })),
      total,
      pagination,
    );
  }

  async create(dto: CreateProductDto) {
    if (dto.sku) await this.assertSkuFree(dto.sku);
    if (dto.categoryId) await this.findCategoryOrFail(dto.categoryId);
    try {
      const product = await this.db.product.create({
        data: {
          type: dto.type,
          name: dto.name,
          price: dto.price,
          categoryId: dto.categoryId ?? null,
          description: dto.description || null,
          imageUrl: dto.imageUrl || null,
          promoPrice: dto.promoPrice ?? null,
          sku: dto.sku || null,
          prepTimeMin: dto.prepTimeMin ?? null,
          trackStock: dto.trackStock,
          active: dto.active,
        } as never,
      });
      await this.audit.write({
        action: 'PRODUCT_CREATED',
        entityType: 'product',
        entityId: product.id,
        after: { name: product.name, price: dto.price },
      });
      return this.productToDto(product);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'SKU_TAKEN',
          message: `O SKU "${dto.sku}" ja esta em uso.`,
        });
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateProductDto) {
    const product = await this.findProductOrFail(id);
    if (dto.sku && dto.sku !== product.sku) await this.assertSkuFree(dto.sku);
    if (dto.categoryId) await this.findCategoryOrFail(dto.categoryId);
    try {
      const updated = await this.db.product.update({
        where: { id },
        data: {
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined ? { description: dto.description || null } : {}),
          ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl || null } : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.promoPrice !== undefined ? { promoPrice: dto.promoPrice } : {}),
          ...(dto.sku !== undefined ? { sku: dto.sku || null } : {}),
          ...(dto.prepTimeMin !== undefined ? { prepTimeMin: dto.prepTimeMin } : {}),
          ...(dto.trackStock !== undefined ? { trackStock: dto.trackStock } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
          ...(dto.available !== undefined ? { available: dto.available } : {}),
        },
      });
      await this.audit.write({
        action: 'PRODUCT_UPDATED',
        entityType: 'product',
        entityId: id,
        before: { name: product.name, price: Number(product.price), active: product.active },
        after: { name: updated.name, price: Number(updated.price), active: updated.active },
      });
      return this.productToDto(updated);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'SKU_TAKEN',
          message: `O SKU "${dto.sku}" ja esta em uso.`,
        });
      }
      throw error;
    }
  }

  async remove(id: string) {
    const product = await this.findProductOrFail(id);
    await this.db.product.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await this.audit.write({
      action: 'PRODUCT_DELETED',
      entityType: 'product',
      entityId: id,
      before: { name: product.name },
    });
    return { id, deleted: true };
  }

  async getRecipe(productId: string) {
    await this.findProductOrFail(productId);
    const recipe = await this.db.recipe.findFirst({
      where: { productId },
      include: { items: { include: { ingredient: true }, orderBy: { id: 'asc' } } },
    });
    if (!recipe) {
      return { productId, recipe: null as { id: string; name: string } | null, items: [], totalCost: 0 };
    }
    const items = recipe.items.map((item) => {
      const unitCost = item.ingredient.unitCost !== null ? Number(item.ingredient.unitCost) : null;
      return {
        id: item.id,
        ingredientId: item.ingredientId,
        ingredientName: item.ingredient.name,
        unit: item.ingredient.unit as string,
        unitCost,
        qty: Number(item.qty),
        lineCost: unitCost !== null ? Math.round(Number(item.qty) * unitCost * 100) / 100 : null,
      };
    });
    const totalCost = Math.round(items.reduce((sum, item) => sum + (item.lineCost ?? 0), 0) * 100) / 100;
    return { productId, recipe: { id: recipe.id, name: recipe.name }, items, totalCost };
  }

  async saveRecipe(userId: string, productId: string, dto: SaveRecipeDto) {
    const product = await this.findProductOrFail(productId);
    const ingredientIds = [...new Set(dto.items.map((item) => item.ingredientId))];
    const ingredients = await this.db.inventoryItem.findMany({
      where: { id: { in: ingredientIds }, deletedAt: null },
    });
    if (ingredients.length !== ingredientIds.length) {
      throw new NotFoundException({
        code: 'INGREDIENT_NOT_FOUND',
        message: 'Um ou mais ingredientes nao foram encontrados.',
      });
    }

    await this.db.$transaction(async (tx) => {
      const existing = await tx.recipe.findFirst({ where: { productId } });
      let recipeId: string;
      if (existing) {
        await tx.recipe.update({ where: { id: existing.id }, data: { name: dto.name } });
        await tx.recipeItem.deleteMany({ where: { recipeId: existing.id } });
        recipeId = existing.id;
      } else {
        const created = await tx.recipe.create({ data: { productId, name: dto.name } as never });
        recipeId = created.id;
      }
      for (const item of dto.items) {
        await tx.recipeItem.create({
          data: { recipeId, ingredientId: item.ingredientId, qty: item.qty } as never,
        });
      }
    });

    await this.audit.write(
      {
        action: 'RECIPE_SAVED',
        entityType: 'product',
        entityId: productId,
        after: { name: product.name, ingredients: dto.items.length },
      },
      { userId },
    );

    return this.getRecipe(productId);
  }

  private async findCategoryOrFail(id: string) {
    const category = await this.db.category.findFirst({ where: { id } });
    if (!category || category.deletedAt) {
      throw new NotFoundException({ code: 'CATEGORY_NOT_FOUND', message: 'Categoria nao encontrada.' });
    }
    return category;
  }

  private async findProductOrFail(id: string) {
    const product = await this.db.product.findFirst({ where: { id } });
    if (!product || product.deletedAt) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Produto nao encontrado.' });
    }
    return product;
  }

  async listOptionGroups(productId: string) {
    await this.assertProductExists(productId);
    const groups = await this.db.optionGroup.findMany({
      where: { productId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { options: { orderBy: [{ position: 'asc' }] } },
    });
    return groups.map((group) => ({
      id: group.id,
      name: group.name,
      selection: group.selection,
      required: group.required,
      minSelect: group.minSelect,
      maxSelect: group.maxSelect,
      position: group.position,
      active: group.active,
      options: group.options.map((option) => ({
        id: option.id,
        name: option.name,
        extraPrice: Number(option.extraPrice),
        isDefault: option.isDefault,
        position: option.position,
        active: option.active,
      })),
    }));
  }

  async createOptionGroup(productId: string, dto: CreateOptionGroupDto) {
    await this.assertProductExists(productId);
    const group = await this.db.optionGroup.create({
      data: {
        productId,
        name: dto.name,
        selection: dto.selection,
        required: dto.required,
        minSelect: dto.minSelect,
        maxSelect: dto.maxSelect ?? null,
        position: dto.position,
        active: dto.active,
      } as never,
    });
    await this.audit.write({
      action: 'OPTION_GROUP_SAVED',
      entityType: 'option_group',
      entityId: group.id,
      after: { name: group.name },
    });
    return { id: group.id };
  }

  async updateOptionGroup(groupId: string, dto: UpdateOptionGroupDto) {
    const group = await this.db.optionGroup.findFirst({ where: { id: groupId } });
    if (!group) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Grupo não encontrado.' });
    await this.db.optionGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.selection !== undefined ? { selection: dto.selection } : {}),
        ...(dto.required !== undefined ? { required: dto.required } : {}),
        ...(dto.minSelect !== undefined ? { minSelect: dto.minSelect } : {}),
        ...(dto.maxSelect !== undefined ? { maxSelect: dto.maxSelect } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      } as never,
    });
    await this.audit.write({
      action: 'OPTION_GROUP_SAVED',
      entityType: 'option_group',
      entityId: groupId,
      after: dto as Record<string, unknown>,
    });
    return { id: groupId };
  }

  async removeOptionGroup(groupId: string) {
    const group = await this.db.optionGroup.findFirst({ where: { id: groupId } });
    if (!group) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Grupo não encontrado.' });
    await this.db.optionGroup.delete({ where: { id: groupId } });
    await this.audit.write({
      action: 'OPTION_GROUP_DELETED',
      entityType: 'option_group',
      entityId: groupId,
      before: { name: group.name },
    });
    return { ok: true };
  }

  async createProductOption(groupId: string, dto: CreateProductOptionDto) {
    const group = await this.db.optionGroup.findFirst({ where: { id: groupId } });
    if (!group) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Grupo não encontrado.' });
    const option = await this.db.productOption.create({
      data: {
        groupId,
        name: dto.name,
        extraPrice: dto.extraPrice,
        isDefault: dto.isDefault,
        position: dto.position,
        active: dto.active,
      } as never,
    });
    if (dto.isDefault && group.selection === 'SINGLE') {
      await this.clearOtherDefaults(groupId, option.id);
    }
    await this.audit.write({
      action: 'PRODUCT_OPTION_SAVED',
      entityType: 'product_option',
      entityId: option.id,
      after: { name: option.name },
    });
    return { id: option.id };
  }

  async updateProductOption(optionId: string, dto: UpdateProductOptionDto) {
    const option = await this.db.productOption.findFirst({ where: { id: optionId } });
    if (!option) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Opção não encontrada.' });
    await this.db.productOption.update({
      where: { id: optionId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.extraPrice !== undefined ? { extraPrice: dto.extraPrice } : {}),
        ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      } as never,
    });
    if (dto.isDefault) {
      const group = await this.db.optionGroup.findFirst({ where: { id: option.groupId } });
      if (group?.selection === 'SINGLE') {
        await this.clearOtherDefaults(option.groupId, optionId);
      }
    }
    await this.audit.write({
      action: 'PRODUCT_OPTION_SAVED',
      entityType: 'product_option',
      entityId: optionId,
      after: dto as Record<string, unknown>,
    });
    return { id: optionId };
  }

  async removeProductOption(optionId: string) {
    const option = await this.db.productOption.findFirst({ where: { id: optionId } });
    if (!option) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Opção não encontrada.' });
    await this.db.productOption.delete({ where: { id: optionId } });
    await this.audit.write({
      action: 'PRODUCT_OPTION_DELETED',
      entityType: 'product_option',
      entityId: optionId,
      before: { name: option.name },
    });
    return { ok: true };
  }

  private async clearOtherDefaults(groupId: string, keepId: string) {
    await this.db.productOption.updateMany({
      where: { groupId, isDefault: true, id: { not: keepId } },
      data: { isDefault: false },
    });
  }

  private async assertProductExists(productId: string) {
    const product = await this.db.product.findFirst({ where: { id: productId, deletedAt: null } });
    if (!product) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produto não encontrado.' });
    return product;
  }

  private async assertSkuFree(sku: string) {
    const existing = await this.db.product.findFirst({ where: { sku } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException({ code: 'SKU_TAKEN', message: `O SKU "${sku}" ja esta em uso.` });
    }
  }

  private categoryToDto(category: { id: string; name: string; position: number; active: boolean }) {
    return {
      id: category.id,
      name: category.name,
      position: category.position,
      active: category.active,
    };
  }

  private productToDto(product: {
    id: string;
    type: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    price: unknown;
    promoPrice: unknown;
    sku: string | null;
    prepTimeMin: number | null;
    trackStock: boolean;
    active: boolean;
    available: boolean;
    categoryId: string | null;
  }) {
    return {
      id: product.id,
      type: product.type,
      name: product.name,
      description: product.description,
      imageUrl: product.imageUrl,
      price: Number(product.price),
      promoPrice: product.promoPrice !== null ? Number(product.promoPrice) : null,
      sku: product.sku,
      prepTimeMin: product.prepTimeMin,
      trackStock: product.trackStock,
      active: product.active,
      available: product.available,
      categoryId: product.categoryId,
    };
  }
}
