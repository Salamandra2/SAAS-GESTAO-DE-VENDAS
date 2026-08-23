import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { getRequestContext } from '../../common/context/request-context';
import { AuditService } from '../audit/audit.service';
import { buildPaginated, normalizePagination } from '../../common/utils/pagination';
import {
  TERMINAL_STATUSES,
  TRANSITION_MAP,
} from './orders.schemas';
import type {
  AddItemsDto,
  CreateOrderDto,
  ListOrdersQueryDto,
  PayOrderDto,
  UpdateStatusDto,
} from './orders.schemas';

interface AuthUserContext {
  userId: string;
  permissions: string[];
}

type TxClient = Prisma.TransactionClient;

function tenantId(): string {
  return getRequestContext()?.tenantId ?? '';
}

interface ItemInput {
  productId: string;
  qty: number;
  notes?: string;
  optionIds?: string[];
}

interface ProductRef {
  productId: string;
  categoryId: string | null;
}

interface PromotionLike {
  id: string;
  name: string;
  type: string;
  value: Prisma.Decimal | null;
  scope: string;
  scopeCategoryId: string | null;
  scopeProductId: string | null;
  freeProductId: string | null;
  startsAt: Date;
  endsAt: Date | null;
  daysHours: unknown;
  minOrderValue: Prisma.Decimal | null;
  usageLimit: number | null;
  usedCount: number;
}

export interface AppliedDiscount {
  promotionId: string | null;
  promotionName: string | null;
  couponId: string | null;
  couponCode: string | null;
  discount: number;
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  private async buildItemsData(dtoItems: ItemInput[]) {
    const productIds = [...new Set(dtoItems.map((item) => item.productId))];
    const products = await this.db.product.findMany({
      where: { id: { in: productIds }, active: true, available: true },
    });
    if (products.length !== productIds.length) {
      throw new BadRequestException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Um ou mais produtos não foram encontrados, estão inativos ou indisponíveis.',
      });
    }

    const allOptionIds = [...new Set(dtoItems.flatMap((item) => item.optionIds ?? []))];
    const selectedOptions = allOptionIds.length
      ? await this.db.productOption.findMany({
          where: { id: { in: allOptionIds }, active: true },
          include: { group: true },
        })
      : [];
    const optionById = new Map(selectedOptions.map((option) => [option.id, option]));

    const groupIds = [...new Set(selectedOptions.map((option) => option.groupId))];
    const involvedGroups = groupIds.length
      ? await this.db.optionGroup.findMany({ where: { id: { in: groupIds }, active: true } })
      : [];
    const activeGroupIds = new Set(involvedGroups.map((group) => group.id));

    const productGroups =
      productIds.length > 0
        ? await this.db.optionGroup.findMany({
            where: { productId: { in: productIds }, active: true },
            select: {
              id: true,
              name: true,
              selection: true,
              required: true,
              minSelect: true,
              maxSelect: true,
              productId: true,
            },
          })
        : [];
    const groupsByProduct = new Map<string, typeof productGroups>();
    for (const group of productGroups) {
      if (!group.productId) continue;
      const list = groupsByProduct.get(group.productId) ?? [];
      list.push(group);
      groupsByProduct.set(group.productId, list);
    }

    let subtotal = 0;
    const productRefs: ProductRef[] = [];
    const itemsData = dtoItems.map((item) => {
      const product = products.find((p) => p.id === item.productId)!;
      productRefs.push({ productId: product.id, categoryId: product.categoryId });

      const chosen = (item.optionIds ?? []).map((optionId) => {
        const option = optionById.get(optionId);
        if (!option || option.group.productId !== product.id || !activeGroupIds.has(option.groupId)) {
          throw new UnprocessableEntityException({
            code: 'OPTION_INVALID',
            message: 'Opção inválida para um dos produtos do pedido.',
          });
        }
        return option;
      });

      for (const group of groupsByProduct.get(product.id) ?? []) {
        const count = chosen.filter((option) => option.groupId === group.id).length;
        if (group.required && count === 0) {
          throw new UnprocessableEntityException({
            code: 'OPTIONS_VALIDATION',
            message: `Selecione uma opção em "${group.name}".`,
          });
        }
        if (group.selection === 'SINGLE' && count > 1) {
          throw new UnprocessableEntityException({
            code: 'OPTIONS_VALIDATION',
            message: `"${group.name}" permite apenas uma opção.`,
          });
        }
        if (group.selection === 'MULTIPLE' && count > 0 && group.minSelect > count) {
          throw new UnprocessableEntityException({
            code: 'OPTIONS_VALIDATION',
            message: `"${group.name}" exige pelo menos ${group.minSelect} opções.`,
          });
        }
        if (group.selection === 'MULTIPLE' && group.maxSelect !== null && count > group.maxSelect) {
          throw new UnprocessableEntityException({
            code: 'OPTIONS_VALIDATION',
            message: `"${group.name}" permite no máximo ${group.maxSelect} opções.`,
          });
        }
      }

      const extrasTotal = chosen.reduce((sum, option) => sum + Number(option.extraPrice), 0);
      const unitPrice = Math.round((Number(product.promoPrice ?? product.price) + extrasTotal) * 100) / 100;
      const total = unitPrice * item.qty;
      subtotal += total;
      return {
        productId: product.id,
        nameSnapshot: product.name,
        unitPrice,
        qty: item.qty,
        total,
        notes: item.notes ?? null,
        options: {
          create: chosen.map((option) => ({
            tenantId: tenantId(),
            optionId: option.id,
            nameSnapshot: option.name,
            priceDelta: new Prisma.Decimal(Number(option.extraPrice)),
            qty: new Prisma.Decimal(1),
          })),
        },
      };
    });

    return { subtotal, itemsData, productRefs };
  }

  private isWithinWindow(daysHours: unknown, now: Date): boolean {
    if (!daysHours || typeof daysHours !== 'object') return true;
    const window = daysHours as { days?: unknown; start?: unknown; end?: unknown };
    if (!Array.isArray(window.days) || typeof window.start !== 'string' || typeof window.end !== 'string') {
      return false;
    }
    const day = now.getDay();
    if (!window.days.includes(day)) return false;
    const toMinutes = (value: string) => {
      const [h, m] = value.split(':').map(Number);
      return (h ?? 0) * 60 + (m ?? 0);
    };
    const start = toMinutes(window.start);
    const end = toMinutes(window.end);
    const current = now.getHours() * 60 + now.getMinutes();
    if (start <= end) return current >= start && current < end;
    return current >= start || current < end;
  }

  private computePromoDiscount(
    promo: PromotionLike,
    subtotal: number,
    productRefs: ProductRef[],
    unitPriceByProduct: Map<string, number>,
  ): number {
    switch (promo.type) {
      case 'PERCENT':
      case 'HAPPY_HOUR': {
        const percent = Number(promo.value ?? 0);
        return Math.round(((subtotal * Math.min(percent, 100)) / 100) * 100) / 100;
      }
      case 'FIXED':
        return Math.min(Number(promo.value ?? 0), subtotal);
      case 'FREE_PRODUCT': {
        if (!promo.freeProductId) return 0;
        const hasFreeProduct = productRefs.some((ref) => ref.productId === promo.scopeProductId);
        const directInCart = productRefs.some((ref) => ref.productId === promo.freeProductId);
        if (!hasFreeProduct && !directInCart && promo.scope !== 'ALL') return 0;
        const unitPrice = unitPriceByProduct.get(promo.freeProductId) ?? 0;
        return unitPrice > 0 ? Math.min(unitPrice, subtotal) : 0;
      }
      default:
        return 0;
    }
  }

  private assertPromotionEligible(
    promo: PromotionLike,
    subtotal: number,
    productRefs: ProductRef[],
    now: Date,
    unitPriceByProduct: Map<string, number> = new Map(),
  ): number {
    const nowMs = now.getTime();
    if (nowMs < promo.startsAt.getTime()) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `A promoção "${promo.name}" ainda não começou.`,
      });
    }
    if (promo.endsAt && nowMs > promo.endsAt.getTime()) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `A promoção "${promo.name}" já terminou.`,
      });
    }
    if (
      promo.usageLimit !== null &&
      promo.usedCount >= promo.usageLimit
    ) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `A promoção "${promo.name}" esgotou o limite de utilizações.`,
      });
    }
    if (promo.minOrderValue !== null && subtotal < Number(promo.minOrderValue)) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `Pedido mínimo de ${Number(promo.minOrderValue).toFixed(2)} para "${promo.name}".`,
      });
    }
    if (promo.scope === 'CATEGORY' && !productRefs.some((ref) => ref.categoryId === promo.scopeCategoryId)) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `Nenhum item do pedido pertence à categoria da promoção "${promo.name}".`,
      });
    }
    if (promo.scope === 'PRODUCT' && !productRefs.some((ref) => ref.productId === promo.scopeProductId)) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `Nenhum item do pedido pertence ao escopo da promoção "${promo.name}".`,
      });
    }
    if (!this.isWithinWindow(promo.daysHours, now)) {
      throw new UnprocessableEntityException({
        code: 'PROMO_NOT_APPLICABLE',
        message: `"${promo.name}" está fora do horário de validade.`,
      });
    }
    return this.computePromoDiscount(promo, subtotal, productRefs, unitPriceByProduct);
  }

  private async resolveAutomaticDiscount(
    subtotal: number,
    productRefs: ProductRef[],
    unitPriceByProduct: Map<string, number>,
  ): Promise<AppliedDiscount> {
    const now = new Date();
    const candidates = await this.db.promotion.findMany({
      where: {
        active: true,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gte: now } }],
      },
    });
    const prices = await this.pricesForPromotions(candidates, unitPriceByProduct);
    const eligible = candidates.filter((promo) => {
      if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit) return false;
      try {
        this.assertPromotionEligible(promo, subtotal, productRefs, now, prices);
        return true;
      } catch {
        return false;
      }
    });
    let best: AppliedDiscount = {
      promotionId: null,
      promotionName: null,
      couponId: null,
      couponCode: null,
      discount: 0,
    };
    for (const promo of eligible) {
      const discount = this.computePromoDiscount(promo, subtotal, productRefs, prices);
      if (discount > best.discount) {
        best = { promotionId: promo.id, promotionName: promo.name, couponId: null, couponCode: null, discount };
      }
    }
    return best;
  }

  private async pricesForPromotions(
    promotions: PromotionLike[],
    unitPriceByProduct: Map<string, number>,
  ): Promise<Map<string, number>> {
    const freeIds = [
      ...new Set(
        promotions
          .filter((promotion) => promotion.type === 'FREE_PRODUCT' && promotion.freeProductId)
          .map((promotion) => promotion.freeProductId!),
      ),
    ].filter((id) => !unitPriceByProduct.has(id));
    const prices = new Map(unitPriceByProduct);
    if (freeIds.length === 0) return prices;
    const products = await this.db.product.findMany({
      where: { id: { in: freeIds } },
      select: { id: true, price: true },
    });
    for (const product of products) {
      prices.set(product.id, Number(product.price));
    }
    return prices;
  }

  private async resolveExplicitDiscount(
    dto: { couponCode?: string; promotionId?: string },
    subtotal: number,
    productRefs: ProductRef[],
    unitPriceByProduct: Map<string, number>,
    customerId: string | undefined,
  ): Promise<AppliedDiscount> {
    if (dto.couponCode) {
      const code = dto.couponCode.toUpperCase();
      const coupon = await this.db.coupon.findFirst({ where: { code } });
      if (!coupon || !coupon.active) {
        throw new UnprocessableEntityException({ code: 'COUPON_INVALID', message: `Cupom "${code}" inválido.` });
      }
      if (coupon.expiresAt && Date.now() > coupon.expiresAt.getTime()) {
        throw new UnprocessableEntityException({ code: 'COUPON_EXPIRED', message: 'Cupom expirado.' });
      }
      if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) {
        throw new UnprocessableEntityException({
          code: 'COUPON_EXHAUSTED',
          message: 'Cupom esgotou o limite de utilizações.',
        });
      }
      if (customerId && coupon.perCustomerLimit !== null) {
        const customerUses = await this.db.couponRedemption.count({
          where: { couponId: coupon.id, customerId },
        });
        if (customerUses >= coupon.perCustomerLimit) {
          throw new UnprocessableEntityException({
            code: 'COUPON_PER_CUSTOMER_LIMIT',
            message: 'Já usou este cupom o número máximo de vezes.',
          });
        }
      }
      const promotion = await this.db.promotion.findFirst({ where: { id: coupon.promotionId } });
      if (!promotion) {
        throw new UnprocessableEntityException({ code: 'COUPON_INVALID', message: 'Cupom inválido.' });
      }
      const prices = await this.pricesForPromotions([promotion], unitPriceByProduct);
      const discount = this.assertPromotionEligible(promotion, subtotal, productRefs, new Date(), prices);
      return {
        promotionId: promotion.id,
        promotionName: promotion.name,
        couponId: coupon.id,
        couponCode: coupon.code,
        discount,
      };
    }

    const promotion = await this.db.promotion.findFirst({ where: { id: dto.promotionId! } });
    if (!promotion) {
      throw new UnprocessableEntityException({ code: 'PROMO_NOT_FOUND', message: 'Promoção não encontrada.' });
    }
    const prices = await this.pricesForPromotions([promotion], unitPriceByProduct);
    const discount = this.assertPromotionEligible(promotion, subtotal, productRefs, new Date(), prices);
    return { promotionId: promotion.id, promotionName: promotion.name, couponId: null, couponCode: null, discount };
  }

  async create(user: AuthUserContext, dto: CreateOrderDto, opts?: { source?: string }) {
    const { subtotal, itemsData, productRefs } = await this.buildItemsData(dto.items);
    const unitPriceByProduct = new Map(itemsData.map((item) => [item.productId, item.unitPrice]));

    let appliedDiscount: AppliedDiscount = {
      promotionId: null,
      promotionName: null,
      couponId: null,
      couponCode: null,
      discount: 0,
    };
    if (dto.couponCode || dto.promotionId) {
      appliedDiscount = await this.resolveExplicitDiscount(
        dto,
        subtotal,
        productRefs,
        unitPriceByProduct,
        dto.customerId,
      );
    } else if (!dto.discountAmount) {
      appliedDiscount = await this.resolveAutomaticDiscount(subtotal, productRefs, unitPriceByProduct);
    }

    let deliveryFee = 0;
    let deliveryContext: {
      customerId: string;
      customerNameSnapshot: string | null;
      customerPhoneSnapshot: string | null;
      zoneId: string;
      zoneName: string;
      etaMinutes: number | null;
      addressSnapshot: Record<string, unknown> | null;
      minOrderValue: number | null;
      freeAbove: number | null;
    } | null = null;

    if (dto.type === 'DELIVERY') {
      const [customer, zone] = await Promise.all([
        this.db.customer.findFirst({ where: { id: dto.customerId!, deletedAt: null }, include: { addresses: true } }),
        this.db.deliveryZone.findFirst({ where: { id: dto.deliveryZoneId! } }),
      ]);
      if (!customer) throw new BadRequestException({ code: 'CUSTOMER_NOT_FOUND', message: 'Cliente não encontrado.' });
      if (!zone || !zone.active) {
        throw new BadRequestException({ code: 'ZONE_NOT_FOUND', message: 'Zona de entrega não encontrada ou inativa.' });
      }
      const minOrderValue = zone.minOrderValue !== null ? Number(zone.minOrderValue) : null;
      if (minOrderValue !== null && subtotal < minOrderValue) {
        throw new UnprocessableEntityException({
          code: 'BELOW_MIN_ORDER',
          message: `Pedido mínimo para "${zone.name}": ${minOrderValue.toFixed(2)}.`,
        });
      }
      const freeAbove = zone.freeAbove !== null ? Number(zone.freeAbove) : null;
      const feeEligible = freeAbove === null || subtotal < freeAbove;
      deliveryFee = feeEligible ? Math.round(Number(zone.fee) * 100) / 100 : 0;

      const addresses = customer.addresses;
      const address =
        (dto.addressId ? addresses.find((a) => a.id === dto.addressId) : undefined) ??
        addresses.find((a) => a.isDefault) ??
        addresses[0];
      if (!address) {
        throw new BadRequestException({
          code: 'ADDRESS_REQUIRED',
          message: 'Cliente não tem endereço de entrega cadastrado.',
        });
      }
      deliveryContext = {
        customerId: customer.id,
        customerNameSnapshot: customer.name,
        customerPhoneSnapshot: customer.phone,
        zoneId: zone.id,
        zoneName: zone.name,
        etaMinutes: zone.etaMinutes,
        addressSnapshot: {
          label: address.label,
          street: address.street,
          number: address.number,
          complement: address.complement,
          district: address.district,
          reference: address.reference,
          zoneName: zone.name,
        },
        minOrderValue,
        freeAbove,
      };
    }

    const discountAmount = dto.discountAmount ?? 0;
    if (discountAmount > subtotal) {
      throw new UnprocessableEntityException({
        code: 'DISCOUNT_EXCEEDS_TOTAL',
        message: 'Desconto maior que o valor dos itens.',
      });
    }
    if (discountAmount > 0 && !user.permissions.includes('*') && !user.permissions.includes('orders.apply_discount')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Você não tem permissão para aplicar descontos.',
      });
    }

    const totalDiscount = Math.min(subtotal, discountAmount + appliedDiscount.discount);
    const total = Math.round((subtotal - totalDiscount + deliveryFee) * 100) / 100;
    const paidNow = dto.payments.length > 0;

    let cashSessionId: string | null | undefined;
    if (paidNow && dto.payments.some((p) => p.method === 'CASH')) {
      const session = await this.db.cashSession.findFirst({
        where: { userId: user.userId, status: 'OPEN' },
      });
      if (!session) {
        throw new UnprocessableEntityException({
          code: 'CASH_SESSION_REQUIRED',
          message: 'Abra o caixa para receber pagamentos em dinheiro.',
        });
      }
      cashSessionId = session.id;
    }

    const paymentsTotal = dto.payments.reduce((sum, p) => sum + p.amount, 0);
    if (paidNow && Math.abs(paymentsTotal - total) > 0.001 && !dto.payments.some((p) => p.method === 'CASH')) {
      throw new UnprocessableEntityException({
        code: 'PAYMENT_MISMATCH',
        message: `Pagamentos (${paymentsTotal.toFixed(2)}) diferem do total (${total.toFixed(2)}).`,
      });
    }
    if (paidNow && dto.payments.some((p) => p.method === 'CASH') && paymentsTotal < total) {
      throw new UnprocessableEntityException({
        code: 'PAYMENT_MISMATCH',
        message: 'Valor em dinheiro menor que o total.',
      });
    }

    let sequence = await this.db.sequence.findFirst({ where: { scope: 'order' } });
    if (!sequence) {
      try {
        sequence = await this.db.sequence.create({ data: { scope: 'order', value: 0 } as never });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
        sequence = await this.db.sequence.findFirstOrThrow({ where: { scope: 'order' } });
      }
    }
    const sequenceId = sequence.id;

    let ticketSequenceId: string | null = null;
    if (dto.type === 'TICKET') {
      let ticketSeq = await this.db.sequence.findFirst({ where: { scope: 'ticket' } });
      if (!ticketSeq) {
        try {
          ticketSeq = await this.db.sequence.create({ data: { scope: 'ticket', value: 0 } as never });
        } catch (error) {
          if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
          ticketSeq = await this.db.sequence.findFirstOrThrow({ where: { scope: 'ticket' } });
        }
      }
      ticketSequenceId = ticketSeq.id;
    }

    if (dto.tableId && dto.type === 'TABLE') {
      const table = await this.db.diningTable.findFirst({ where: { id: dto.tableId } });
      if (!table || table.deletedAt) {
        throw new BadRequestException({ code: 'TABLE_NOT_FOUND', message: 'Mesa não encontrada.' });
      }
    }

    const order = await this.db.$transaction(async (tx) => {
      const numbered = await tx.sequence.update({
        where: { id: sequenceId },
        data: { value: { increment: 1 } },
      });
      const ticketNumbered = ticketSequenceId
        ? await tx.sequence.update({ where: { id: ticketSequenceId }, data: { value: { increment: 1 } } })
        : null;

      if (dto.tableId && dto.type === 'TABLE') {
        await tx.diningTable.update({
          where: { id: dto.tableId },
          data: { status: 'OCCUPIED' },
        });
      }

      const created = await tx.order.create({
        data: {
          tenantId: tenantId(),
          number: numbered.value,
          type: dto.type,
          status: paidNow ? 'COMPLETED' : 'PENDING',
          createdById: user.userId || null,
          source: opts?.source ?? 'PDV',
          tableId: dto.type === 'TABLE' ? (dto.tableId ?? null) : null,
          ticketNumber: ticketNumbered?.value ?? null,
          notes: dto.notes ?? null,
          cashSessionId: cashSessionId ?? null,
          customerSnapshot:
            dto.customerName || dto.customerPhone
              ? { name: dto.customerName, phone: dto.customerPhone }
              : deliveryContext
                ? { name: deliveryContext.customerNameSnapshot, phone: deliveryContext.customerPhoneSnapshot }
                : Prisma.JsonNull,
          customerId: deliveryContext?.customerId ?? null,
          deliveryZoneId: deliveryContext?.zoneId ?? null,
          deliveryFee: new Prisma.Decimal(deliveryFee),
          deliveryAddress: deliveryContext?.addressSnapshot ? (deliveryContext.addressSnapshot as never) : Prisma.JsonNull,
          subtotal: new Prisma.Decimal(subtotal),
          discount: new Prisma.Decimal(totalDiscount),
          discountReason: discountAmount > 0 ? dto.discountReason ?? null : appliedDiscount.promotionName,
          couponId: appliedDiscount.couponId,
          total: new Prisma.Decimal(total),
          completedAt: paidNow ? new Date() : null,
          items: {
            create: itemsData.map((item) => ({
              tenantId: tenantId(),
              ...item,
              unitPrice: new Prisma.Decimal(item.unitPrice),
              qty: new Prisma.Decimal(item.qty),
              total: new Prisma.Decimal(item.total),
            })),
          },
          payments: paidNow
            ? {
                create: dto.payments.map((payment) => ({
                  tenantId: tenantId(),
                  method: payment.method,
                  amount: new Prisma.Decimal(payment.amount),
                  receivedAmount:
                    payment.receivedAmount !== undefined ? new Prisma.Decimal(payment.receivedAmount) : null,
                  changeDue:
                    payment.method === 'CASH' && payment.receivedAmount
                      ? new Prisma.Decimal(Math.max(0, payment.receivedAmount - payment.amount))
                      : null,
                  cashSessionId: payment.method === 'CASH' ? cashSessionId : null,
                  userId: user.userId,
                })),
              }
            : undefined,
          statusHistory: {
            create: {
              tenantId: tenantId(),
              userId: user.userId || null,
              toStatus: paidNow ? ('COMPLETED' as never) : ('PENDING' as never),
            },
          },
        } as never,
        include: { items: true, payments: true },
      });

      if (appliedDiscount.promotionId) {
        await tx.promotion.update({
          where: { id: appliedDiscount.promotionId },
          data: { usedCount: { increment: 1 } },
        });
      }
      if (appliedDiscount.couponId) {
        await tx.coupon.update({
          where: { id: appliedDiscount.couponId },
          data: { uses: { increment: 1 } },
        });
        await tx.couponRedemption.create({
          data: {
            tenantId: tenantId(),
            couponId: appliedDiscount.couponId,
            orderId: created.id,
            customerId: dto.customerId ?? null,
          } as never,
        });
      }

      if (paidNow) {
        await this.deductStockForOrder(tx as unknown as TxClient, created.id, user.userId);
      }

      return created;
    });

    await this.audit.write(
      {
        action: paidNow ? 'ORDER_COMPLETED' : 'ORDER_CREATED',
        entityType: 'order',
        entityId: order.id,
        after: {
          number: order.number,
          total,
          discount: totalDiscount,
          deliveryFee,
          promotion: appliedDiscount.promotionName,
          coupon: appliedDiscount.couponCode,
        },
      },
      { tenantId: order.tenantId, userId: user.userId || undefined },
    );

    return {
      id: order.id,
      number: order.number,
      type: order.type,
      status: order.status,
      tableId: order.tableId,
      ticketNumber: order.ticketNumber,
      subtotal,
      discount: totalDiscount,
      promotionName: appliedDiscount.promotionName,
      couponCode: appliedDiscount.couponCode,
      deliveryFee,
      total,
      changeDue: order.payments.reduce((sum, p) => sum + Number(p.changeDue ?? 0), 0),
      items: order.items.map((item) => ({
        id: item.id,
        name: item.nameSnapshot,
        qty: Number(item.qty),
        unitPrice: Number(item.unitPrice),
        total: Number(item.total),
      })),
    };
  }

  async list(query: ListOrdersQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.tableId ? { tableId: query.tableId } : {}),
    };
    const [items, totalCount] = await this.db.$transaction([
      this.db.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          number: true,
          type: true,
          status: true,
          total: true,
          tableId: true,
          ticketNumber: true,
          table: { select: { name: true } },
          zone: { select: { name: true } },
          courier: { select: { id: true, name: true } },
          customer: { select: { id: true, name: true, phone: true } },
          createdAt: true,
        },
      }),
      this.db.order.count({ where }),
    ]);
    return buildPaginated(
      items.map((order) => ({
        id: order.id,
        number: order.number,
        type: order.type,
        status: order.status,
        total: Number(order.total),
        tableId: order.tableId,
        tableName: order.table?.name ?? null,
        ticketNumber: order.ticketNumber,
        zoneName: order.zone?.name ?? null,
        courierName: order.courier?.name ?? null,
        customerName: order.customer?.name ?? null,
        createdAt: order.createdAt,
      })),
      totalCount,
      pagination,
    );
  }

  async getById(id: string) {
    const order = await this.db.order.findFirst({
      where: { id },
      include: {
        items: {
          select: {
            id: true,
            nameSnapshot: true,
            unitPrice: true,
            qty: true,
            total: true,
            notes: true,
            options: { select: { id: true, nameSnapshot: true, priceDelta: true } },
          },
        },
        payments: { select: { id: true, method: true, amount: true, changeDue: true, paidAt: true } },
        zone: { select: { id: true, name: true, etaMinutes: true } },
        courier: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });

    return {
      ...order,
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      deliveryFee: Number(order.deliveryFee),
      total: Number(order.total),
      items: order.items.map((item) => ({
        id: item.id,
        name: item.nameSnapshot,
        unitPrice: Number(item.unitPrice),
        qty: Number(item.qty),
        total: Number(item.total),
        notes: item.notes,
        options: item.options.map((option) => ({
          id: option.id,
          name: option.nameSnapshot,
          priceDelta: Number(option.priceDelta),
        })),
      })),
      payments: order.payments.map((payment) => ({
        id: payment.id,
        method: payment.method,
        amount: Number(payment.amount),
        changeDue: Number(payment.changeDue ?? 0),
        paidAt: payment.paidAt,
      })),
    };
  }

  async assignCourier(userId: string, orderId: string, courierId: string) {
    const order = await this.db.order.findFirst({ where: { id: orderId } });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });
    if (order.type !== 'DELIVERY') {
      throw new UnprocessableEntityException({
        code: 'ONLY_FOR_DELIVERY',
        message: 'Entregador só pode ser atribuído a pedidos de delivery.',
      });
    }
    if (TERMINAL_STATUSES.has(order.status)) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Pedido ${order.status} não aceita atribuição de entregador.`,
      });
    }

    const courier = await this.db.user.findFirst({
      where: { id: courierId },
      include: { role: { select: { permissions: true } } },
    });
    const perms = (courier?.role?.permissions ?? []) as string[];
    if (!courier || !(perms.includes('delivery.deliver') || perms.includes('*'))) {
      throw new UnprocessableEntityException({
        code: 'INVALID_COURIER',
        message: 'Utilizador não tem permissão de entrega.',
      });
    }

    await this.db.order.update({
      where: { id: orderId },
      data: { courierId },
    });

    await this.audit.write(
      { action: 'ORDER_COURIER_ASSIGNED', entityType: 'order', entityId: orderId, after: { courierId } },
      { tenantId: order.tenantId, userId },
    );

    return { id: orderId, courierId };
  }

  async cancel(userId: string, id: string, reason: string) {
    const order = await this.db.order.findFirst({ where: { id } });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });
    if (order.status === 'CANCELLED' || order.status === 'REFUSED') {
      throw new ConflictException({ code: 'ALREADY_CANCELLED', message: 'Pedido já cancelado.' });
    }

    const updated = await this.db.$transaction(async (tx) => {
      const result = await tx.order.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelReason: reason,
          statusHistory: {
            create: { tenantId: tenantId(), userId, toStatus: 'CANCELLED' as never },
          },
        },
      });

      if (result.tableId) {
        const openLeft = await tx.order.count({
          where: {
            tableId: result.tableId,
            status: { in: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] as never },
            id: { not: id },
          },
        });
        if (openLeft === 0) {
          await tx.diningTable.update({ where: { id: result.tableId }, data: { status: 'FREE' } });
        }
      }

      return result;
    });

    await this.audit.write(
      { action: 'ORDER_CANCELLED', entityType: 'order', entityId: id, after: { reason } },
      { tenantId: updated.tenantId, userId },
    );

    return { id: updated.id, status: updated.status };
  }

  async updateStatus(userId: string, id: string, dto: UpdateStatusDto) {
    const order = await this.db.order.findFirst({ where: { id } });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });
    if (TERMINAL_STATUSES.has(order.status)) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Pedido ${order.status} não aceita novas transições.`,
      });
    }
    const allowed = TRANSITION_MAP[order.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Não é possível ir de ${order.status} para ${dto.status}. Permitidos: ${allowed.join(', ') || 'nenhum'}.`,
      });
    }
    if (dto.status === 'OUT_FOR_DELIVERY' && order.type !== 'DELIVERY') {
      throw new UnprocessableEntityException({
        code: 'ONLY_FOR_DELIVERY',
        message: '"Saiu para entrega" só se aplica a pedidos de delivery.',
      });
    }

    const updated = await this.db.$transaction(async (tx) => {
      const result = await tx.order.update({
        where: { id },
        data: {
          status: dto.status,
          completedAt: dto.status === 'COMPLETED' ? new Date() : null,
          statusHistory: {
            create: { tenantId: tenantId(), userId, fromStatus: order.status as never, toStatus: dto.status as never },
          },
        },
      });

      if (dto.status === 'COMPLETED') {
        await this.deductStockForOrder(tx as unknown as TxClient, id, userId);
      }

      return result;
    });

    await this.audit.write(
      { action: 'ORDER_STATUS_CHANGED', entityType: 'order', entityId: id, after: { from: order.status, to: dto.status } },
      { tenantId: updated.tenantId, userId },
    );

    return { id: updated.id, status: updated.status };
  }

  async addItems(user: AuthUserContext, id: string, dto: AddItemsDto) {
    const order = await this.db.order.findFirst({ where: { id }, include: { items: true } });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });
    if (!['PENDING', 'CONFIRMED', 'PREPARING'].includes(order.status)) {
      throw new ConflictException({
        code: 'ORDER_NOT_MODIFIABLE',
        message: `Pedido ${order.status} não aceita novos itens.`,
      });
    }

    const { subtotal: addedSubtotal, itemsData } = await this.buildItemsData(dto.items);
    const addedTotal = addedSubtotal;

    const subtotal = Number(order.subtotal) + addedTotal;
    const discountAmount = Number(order.discount);
    const total = Math.round((subtotal - discountAmount) * 100) / 100;

    await this.db.order.update({
      where: { id },
      data: {
        subtotal: new Prisma.Decimal(subtotal),
        total: new Prisma.Decimal(total),
        items: {
          create: itemsData.map((item) => ({
            tenantId: tenantId(),
            ...item,
            unitPrice: new Prisma.Decimal(item.unitPrice),
            qty: new Prisma.Decimal(item.qty),
            total: new Prisma.Decimal(item.total),
          })),
        },
      },
    });

    await this.audit.write(
      { action: 'ORDER_ITEMS_ADDED', entityType: 'order', entityId: id, after: { addedTotal, subtotal, total } },
      { tenantId: order.tenantId, userId: user.userId },
    );

    return { id, subtotal, total, itemsCount: order.items.length + itemsData.length };
  }

  async pay(user: AuthUserContext, id: string, dto: PayOrderDto) {
    const order = await this.db.order.findFirst({ where: { id }, include: { payments: true } });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });
    if (order.payments.length > 0 || order.status === 'COMPLETED') {
      throw new ConflictException({ code: 'ORDER_ALREADY_PAID', message: 'Pedido já foi pago.' });
    }
    if (TERMINAL_STATUSES.has(order.status)) {
      throw new ConflictException({ code: 'ORDER_NOT_PAYABLE', message: `Pedido ${order.status} não pode ser pago.` });
    }

    const total = Number(order.total);
    const paymentsTotal = dto.payments.reduce((sum, p) => sum + p.amount, 0);
    const hasCash = dto.payments.some((p) => p.method === 'CASH');

    let cashSessionId: string | null | undefined;
    if (hasCash) {
      const session = await this.db.cashSession.findFirst({
        where: { userId: user.userId, status: 'OPEN' },
      });
      if (!session) {
        throw new UnprocessableEntityException({
          code: 'CASH_SESSION_REQUIRED',
          message: 'Abra o caixa para receber pagamentos em dinheiro.',
        });
      }
      cashSessionId = session.id;
    }
    if (Math.abs(paymentsTotal - total) > 0.001 && !hasCash) {
      throw new UnprocessableEntityException({
        code: 'PAYMENT_MISMATCH',
        message: `Pagamentos (${paymentsTotal.toFixed(2)}) diferem do total (${total.toFixed(2)}).`,
      });
    }
    if (hasCash && paymentsTotal < total) {
      throw new UnprocessableEntityException({
        code: 'PAYMENT_MISMATCH',
        message: 'Valor em dinheiro menor que o total.',
      });
    }

    const updated = await this.db.$transaction(async (tx) => {
      const result = await tx.order.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          cashSessionId: cashSessionId ?? order.cashSessionId,
          payments: {
            create: dto.payments.map((payment) => ({
              tenantId: tenantId(),
              method: payment.method,
              amount: new Prisma.Decimal(payment.amount),
              receivedAmount:
                payment.receivedAmount !== undefined ? new Prisma.Decimal(payment.receivedAmount) : null,
              changeDue:
                payment.method === 'CASH' && payment.receivedAmount
                  ? new Prisma.Decimal(Math.max(0, payment.receivedAmount - payment.amount))
                  : null,
              cashSessionId: payment.method === 'CASH' ? cashSessionId : null,
              userId: user.userId,
            })),
          },
          statusHistory: {
            create: {
              tenantId: tenantId(),
              userId: user.userId,
              fromStatus: order.status as never,
              toStatus: 'COMPLETED' as never,
            },
          },
        },
        include: { payments: true },
      });

      await this.deductStockForOrder(tx as unknown as TxClient, id, user.userId);

      if (order.tableId) {
        const openLeft = await tx.order.count({
          where: {
            tableId: order.tableId,
            status: { in: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] as never },
            id: { not: order.id },
          },
        });
        if (openLeft === 0) {
          await tx.diningTable.update({ where: { id: order.tableId }, data: { status: 'FREE' } });
        }
      }

      return result;
    });

    await this.audit.write(
      { action: 'ORDER_PAID', entityType: 'order', entityId: id, after: { total, paymentsTotal } },
      { tenantId: updated.tenantId, userId: user.userId },
    );

    return {
      id: updated.id,
      number: updated.number,
      status: updated.status,
      total,
      changeDue: updated.payments.reduce((sum, p) => sum + Number(p.changeDue ?? 0), 0),
    };
  }

  private async deductStockForOrder(tx: TxClient, orderId: string, userId: string) {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      select: { productId: true, qty: true },
    });
    if (items.length === 0) return { deducted: 0 };

    const productIds = [...new Set(items.map((item) => item.productId))];
    const recipes = await tx.recipe.findMany({
      where: { productId: { in: productIds } },
      include: {
        items: {
          include: { ingredient: { select: { id: true, name: true, currentQty: true } } },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (recipes.length === 0) return { deducted: 0 };

    const demand = new Map<string, number>();
    for (const item of items) {
      const recipe = recipes.find((r) => r.productId === item.productId);
      if (!recipe) continue;
      for (const recipeItem of recipe.items) {
        const need = Number(recipeItem.qty) * Number(item.qty);
        demand.set(recipeItem.ingredientId, (demand.get(recipeItem.ingredientId) ?? 0) + need);
      }
    }
    if (demand.size === 0) return { deducted: 0 };

    const ingredients = await tx.inventoryItem.findMany({
      where: { id: { in: [...demand.keys()] }, deletedAt: null },
    });
    const byId = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));

    // Tenant NÃO passa pelo escopo automático da extensão: filtre sempre pelo id explícito.
    const tenant = await tx.tenant.findFirst({ where: { id: tenantId() } });
    const strict = Boolean((tenant?.settings as { strictStock?: boolean } | null)?.strictStock);

    if (strict) {
      const shortfalls = [...demand.entries()].filter(([id, needed]) => {
        const ingredient = byId.get(id);
        return !ingredient || Number(ingredient.currentQty) < needed;
      });
      if (shortfalls.length > 0) {
        const detail = shortfalls
          .map(([id, needed]) => {
            const ingredient = byId.get(id);
            const name = ingredient?.name ?? 'insumo';
            const have = ingredient ? Number(ingredient.currentQty) : 0;
            return `${name} (precisa ${needed}, tem ${have})`;
          })
          .join('; ');
        throw new UnprocessableEntityException({
          code: 'INSUFFICIENT_STOCK',
          message: `Estoque insuficiente: ${detail}`,
        });
      }
    }

    let deducted = 0;
    for (const [ingredientId, needed] of demand.entries()) {
      const qty = Math.round(needed * 1000) / 1000;
      if (qty <= 0) continue;
      await tx.inventoryMovement.create({
        data: {
          itemId: ingredientId,
          type: 'SALE',
          qty,
          refType: 'ORDER',
          refId: orderId,
          userId,
        } as never,
      });
      await tx.inventoryItem.update({
        where: { id: ingredientId },
        data: { currentQty: { decrement: qty } },
      });
      deducted++;
    }
    return { deducted };
  }

  async kdsQueue() {    const orders = await this.db.order.findMany({
      where: { status: { in: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] as never } },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      take: 50,
      select: {
        id: true,
        number: true,
        ticketNumber: true,
        type: true,
        status: true,
        priority: true,
        createdAt: true,
        table: { select: { name: true } },
        customerSnapshot: true,
        items: {
          select: { id: true, nameSnapshot: true, qty: true, notes: true },
          orderBy: { id: 'asc' },
        },
      },
    });

    return orders.map((order) => ({
      id: order.id,
      number: order.number,
      ticketNumber: order.ticketNumber,
      type: order.type,
      status: order.status,
      tableName: order.table?.name ?? null,
      customerName:
        order.customerSnapshot && typeof order.customerSnapshot === 'object'
          ? ((order.customerSnapshot as Record<string, unknown>).name as string | undefined) ?? null
          : null,
      createdAt: order.createdAt,
      items: order.items.map((item) => ({
        id: item.id,
        name: item.nameSnapshot,
        qty: Number(item.qty),
        notes: item.notes,
      })),
    }));
  }

  async posProducts(search?: string, categoryId?: string) {
    return this.db.product.findMany({
      where: {
        active: true,
        ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
        ...(categoryId ? { categoryId } : {}),
      },
      select: { id: true, name: true, price: true, promoPrice: true, categoryId: true, available: true },
      orderBy: { name: 'asc' },
      take: 100,
    }).then((list) =>
      list.map((product) => ({
        ...product,
        price: Number(product.price),
        promoPrice: product.promoPrice ? Number(product.promoPrice) : null,
      })),
    );
  }
}
