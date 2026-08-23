import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import type {
  CreateCouponDto,
  CreatePromotionDto,
  ListPromotionsQueryDto,
  UpdateCouponDto,
  UpdatePromotionDto,
} from './promotions.schemas';

@Injectable()
export class PromotionsService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListPromotionsQueryDto) {
    const promotions = await this.db.promotion.findMany({
      where: query.activeOnly ? { active: true } : {},
      orderBy: { createdAt: 'desc' },
      include: {
        scopeCategory: { select: { name: true } },
        scopeProduct: { select: { name: true } },
        freeProduct: { select: { name: true, price: true } },
        coupons: { orderBy: { code: 'asc' } },
      },
    });
    return promotions.map((promotion) => this.promoToDto(promotion));
  }

  async getById(id: string) {
    const promotion = await this.db.promotion.findFirst({ where: { id }, include: { coupons: true } });
    if (!promotion) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Promoção não encontrada.' });
    return this.promoToDto(promotion);
  }

  async create(dto: CreatePromotionDto) {
    await this.validateRefs(dto.scopeCategoryId, dto.scopeProductId, dto.freeProductId);
    const promotion = await this.db.promotion.create({
      data: {
        name: dto.name,
        type: dto.type,
        value: dto.value ?? null,
        scope: dto.scope,
        startsAt: dto.startsAt,
        active: dto.active,
        ...(dto.scopeCategoryId ? { scopeCategoryId: dto.scopeCategoryId } : {}),
        ...(dto.scopeProductId ? { scopeProductId: dto.scopeProductId } : {}),
        ...(dto.freeProductId ? { freeProductId: dto.freeProductId } : {}),
        ...(dto.endsAt ? { endsAt: dto.endsAt } : {}),
        ...(dto.daysHours !== undefined ? { daysHours: dto.daysHours as never } : {}),
        ...(dto.minOrderValue !== undefined ? { minOrderValue: dto.minOrderValue } : {}),
        ...(dto.usageLimit !== undefined ? { usageLimit: dto.usageLimit } : {}),
      } as never,
    });
    await this.audit.write({
      action: 'PROMOTION_SAVED',
      entityType: 'promotion',
      entityId: promotion.id,
      after: { name: promotion.name, type: promotion.type },
    });
    return { id: promotion.id };
  }

  async update(id: string, dto: UpdatePromotionDto) {
    const existing = await this.db.promotion.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Promoção não encontrada.' });
    if (dto.scopeCategoryId || dto.scopeProductId || dto.freeProductId) {
      await this.validateRefs(
        dto.scopeCategoryId ?? undefined,
        dto.scopeProductId ?? undefined,
        dto.freeProductId ?? undefined,
      );
    }
    await this.db.promotion.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.value !== undefined ? { value: dto.value } : {}),
        ...(dto.scope !== undefined ? { scope: dto.scope } : {}),
        ...(dto.scopeCategoryId !== undefined ? { scopeCategoryId: dto.scopeCategoryId } : {}),
        ...(dto.scopeProductId !== undefined ? { scopeProductId: dto.scopeProductId } : {}),
        ...(dto.freeProductId !== undefined ? { freeProductId: dto.freeProductId } : {}),
        ...(dto.startsAt !== undefined ? { startsAt: dto.startsAt } : {}),
        ...(dto.endsAt !== undefined ? { endsAt: dto.endsAt } : {}),
        ...(dto.daysHours !== undefined ? { daysHours: (dto.daysHours ?? null) as never } : {}),
        ...(dto.minOrderValue !== undefined ? { minOrderValue: dto.minOrderValue } : {}),
        ...(dto.usageLimit !== undefined ? { usageLimit: dto.usageLimit } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      } as never,
    });
    await this.audit.write({
      action: 'PROMOTION_SAVED',
      entityType: 'promotion',
      entityId: id,
      after: dto as Record<string, unknown>,
    });
    return { id };
  }

  async remove(id: string) {
    const existing = await this.db.promotion.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Promoção não encontrada.' });
    await this.db.promotion.delete({ where: { id } });
    await this.audit.write({
      action: 'PROMOTION_DELETED',
      entityType: 'promotion',
      entityId: id,
      before: { name: existing.name },
    });
    return { ok: true };
  }

  async createCoupon(promotionId: string, dto: CreateCouponDto) {
    const promotion = await this.db.promotion.findFirst({ where: { id: promotionId } });
    if (!promotion) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Promoção não encontrada.' });
    try {
      const coupon = await this.db.coupon.create({
        data: {
          promotionId,
          code: dto.code,
          ...(dto.maxUses !== undefined ? { maxUses: dto.maxUses } : {}),
          ...(dto.perCustomerLimit !== undefined ? { perCustomerLimit: dto.perCustomerLimit } : {}),
          ...(dto.expiresAt ? { expiresAt: dto.expiresAt } : {}),
        } as never,
      });
      await this.audit.write({
        action: 'COUPON_SAVED',
        entityType: 'coupon',
        entityId: coupon.id,
        after: { code: coupon.code, promotionId },
      });
      return { id: coupon.id, code: coupon.code };
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'COUPON_CODE_TAKEN',
          message: `O cupom "${dto.code}" já existe.`,
        });
      }
      throw error;
    }
  }

  async updateCoupon(couponId: string, dto: UpdateCouponDto) {
    const coupon = await this.db.coupon.findFirst({ where: { id: couponId } });
    if (!coupon) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Cupom não encontrado.' });
    await this.db.coupon.update({
      where: { id: couponId },
      data: {
        ...(dto.active !== undefined ? { active: dto.active } : {}),
        ...(dto.maxUses !== undefined ? { maxUses: dto.maxUses } : {}),
        ...(dto.perCustomerLimit !== undefined ? { perCustomerLimit: dto.perCustomerLimit } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt } : {}),
      } as never,
    });
    await this.audit.write({
      action: 'COUPON_SAVED',
      entityType: 'coupon',
      entityId: couponId,
      after: dto as Record<string, unknown>,
    });
    return { id: couponId };
  }

  async removeCoupon(couponId: string) {
    const coupon = await this.db.coupon.findFirst({ where: { id: couponId } });
    if (!coupon) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Cupom não encontrado.' });
    await this.db.coupon.delete({ where: { id: couponId } });
    await this.audit.write({
      action: 'COUPON_DELETED',
      entityType: 'coupon',
      entityId: couponId,
      before: { code: coupon.code },
    });
    return { ok: true };
  }

  private async validateRefs(categoryId?: string, productId?: string, freeProductId?: string) {
    if (categoryId) {
      const category = await this.db.category.findFirst({ where: { id: categoryId } });
      if (!category) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Categoria não encontrada.' });
    }
    for (const id of [productId, freeProductId]) {
      if (!id) continue;
      const product = await this.db.product.findFirst({ where: { id } });
      if (!product) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produto não encontrado.' });
    }
  }

  private promoToDto(promotion: {
    id: string;
    name: string;
    type: string;
    value: unknown;
    scope: string;
    scopeCategory?: { name: string } | null;
    scopeProduct?: { name: string } | null;
    freeProduct?: { name: string; price: unknown } | null;
    startsAt: Date;
    endsAt: Date | null;
    daysHours: unknown;
    minOrderValue: unknown;
    usageLimit: number | null;
    usedCount: number;
    active: boolean;
    coupons: {
      id: string;
      code: string;
      maxUses: number | null;
      uses: number;
      perCustomerLimit: number | null;
      expiresAt: Date | null;
      active: boolean;
    }[];
  }) {
    return {
      id: promotion.id,
      name: promotion.name,
      type: promotion.type,
      value: promotion.value !== null && promotion.value !== undefined ? Number(promotion.value) : null,
      scope: promotion.scope,
      scopeCategoryName: promotion.scopeCategory?.name ?? null,
      scopeProductName: promotion.scopeProduct?.name ?? null,
      freeProductName: promotion.freeProduct?.name ?? null,
      freeProductPrice:
        promotion.freeProduct?.price != null ? Number(promotion.freeProduct.price) : null,
      startsAt: promotion.startsAt,
      endsAt: promotion.endsAt,
      daysHours: promotion.daysHours ?? null,
      minOrderValue: promotion.minOrderValue !== null ? Number(promotion.minOrderValue) : null,
      usageLimit: promotion.usageLimit,
      usedCount: promotion.usedCount,
      active: promotion.active,
      coupons: promotion.coupons.map((coupon) => ({
        ...coupon,
        expiresAt: coupon.expiresAt,
      })),
    };
  }
}
