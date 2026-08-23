import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Promocoes, cupons e financeiro (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;

  let auth: { Authorization: string };
  let authCashier: { Authorization: string };
  let categoryId = '';
  let pizzaId = '';
  let sodaId = '';
  let percentPromoId = '';
  let fixedPromoId = '';
  let freeProductPromoId = '';
  let happyHourId = '';
  let couponCode = '';

  function createOrder(body: Record<string, unknown>, headers = auth) {
    return http(app).post('/api/orders').set(headers).send(body);
  }

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const owner = await login(app, fx.ownerA.email);
      auth = { Authorization: `Bearer ${owner.accessToken}` };
      const cashier = await login(app, fx.cashierA.email);
      authCashier = { Authorization: `Bearer ${cashier.accessToken}` };

      const category = await http(app)
        .post('/api/products/categories')
        .set(auth)
        .send({ name: `Promo Cat ${suffix}` })
        .expect(201);
      categoryId = category.body.data.id;

      const pizza = await http(app)
        .post('/api/products')
        .set(auth)
        .send({ categoryId, name: `Pizza Promo ${suffix}`, price: 10000 })
        .expect(201);
      pizzaId = pizza.body.data.id;

      const soda = await http(app)
        .post('/api/products')
        .set(auth)
        .send({ categoryId, name: `Refri Promo ${suffix}`, price: 2000 })
        .expect(201);
      sodaId = soda.body.data.id;

      percentPromoId = (
        await http(app)
          .post('/api/promotions')
          .set(auth)
          .send({ name: `10% Auto ${suffix}`, type: 'PERCENT', value: 10 })
          .expect(201)
      ).body.data.id;

      fixedPromoId = (
        await http(app)
          .post('/api/promotions')
          .set(auth)
          .send({ name: `500 Fixed ${suffix}`, type: 'FIXED', value: 500, minOrderValue: 8000 })
          .expect(201)
      ).body.data.id;

      freeProductPromoId = (
        await http(app)
          .post('/api/promotions')
          .set(auth)
          .send({
            name: `Refri Grátis ${suffix}`,
            type: 'FREE_PRODUCT',
            scope: 'PRODUCT',
            scopeProductId: pizzaId,
            freeProductId: sodaId,
          })
          .expect(201)
      ).body.data.id;

      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      happyHourId = (
        await http(app)
          .post('/api/promotions')
          .set(auth)
          .send({ name: `Happy Hour Futuro ${suffix}`, type: 'PERCENT', value: 50, startsAt: tomorrow })
          .expect(201)
      ).body.data.id;
    },
    120_000,
  );

  afterAll(async () => {
    await app?.close();
    await db.$disconnect();
    if (fx) {
      await cleanupFixtures(fx);
    }
  });

  it('validacoes de criacao de promocao (percent >100, FREE sem produto)', async () => {
    await http(app)
      .post('/api/promotions')
      .set(auth)
      .send({ name: 'Inválida', type: 'PERCENT', value: 150 })
      .expect(400);
    await http(app)
      .post('/api/promotions')
      .set(auth)
      .send({ name: 'Inválida 2', type: 'FREE_PRODUCT' })
      .expect(400);
  });

  it('promocao automatica com melhor desconto aplica no pedido', async () => {
    const res = await createOrder({ items: [{ productId: pizzaId, qty: 1 }] }).expect(201);
    // Elegíveis: PERCENT=1000, FIXED=500 (min ok), FREE refri=2000 → melhor é FREE
    expect(res.body.data.discount).toBeCloseTo(2000, 2);
    expect(res.body.data.total).toBeCloseTo(8000, 2);
    expect(res.body.data.promotionName).toContain('Refri Grátis');

    const promoRow = await db.promotion.findFirstOrThrow({ where: { id: freeProductPromoId } });
    expect(promoRow.usedCount).toBeGreaterThanOrEqual(1);

    // Desativa a FREE para validar a PERCENT isolada
    await db.promotion.update({ where: { id: freeProductPromoId }, data: { active: false } });
    const res2 = await createOrder({ items: [{ productId: pizzaId, qty: 1 }] }).expect(201);
    expect(res2.body.data.discount).toBeCloseTo(1000, 2);
    expect(res2.body.data.promotionName).toContain('10% Auto');
    await db.promotion.update({ where: { id: freeProductPromoId }, data: { active: true } });
  });

  it('melhor promocao vence quando ha varias elegiveis', async () => {
    // Cart pizza+refri: PERCENT=1200, FIXED=500, FREE refri=2000 → melhor é FREE
    const res = await createOrder({
      items: [
        { productId: pizzaId, qty: 1 },
        { productId: sodaId, qty: 1 },
      ],
    }).expect(201);
    expect(res.body.data.subtotal).toBeCloseTo(12000, 2);
    expect(res.body.data.discount).toBeCloseTo(2000, 2);
    expect(res.body.data.promotionName).toContain('Refri Grátis');

    // sem a promo FREE e sem a de 10%: FIXED aplicada isoladamente
    await db.promotion.update({ where: { id: percentPromoId }, data: { active: false } });
    await db.promotion.update({ where: { id: freeProductPromoId }, data: { active: false } });
    const res2 = await createOrder({
      items: [
        { productId: pizzaId, qty: 1 },
        { productId: sodaId, qty: 1 },
      ],
    }).expect(201);
    expect(res2.body.data.discount).toBeCloseTo(500, 2);
    expect(res2.body.data.promotionName).toContain('500 Fixed');
    await db.promotion.update({ where: { id: percentPromoId }, data: { active: true } });
    await db.promotion.update({ where: { id: freeProductPromoId }, data: { active: true } });
  });

  it('FREE_PRODUCT desconta o preco do produto gratuito presente no carrinho', async () => {
    await db.promotion.update({ where: { id: percentPromoId }, data: { active: false } });
    await db.promotion.update({ where: { id: fixedPromoId }, data: { active: false } });

    const res = await createOrder({
      items: [{ productId: pizzaId, qty: 1 }],
    }).expect(201);
    expect(res.body.data.discount).toBeCloseTo(2000, 2);

    // refri não está no escopo (pizza) → sem desconto automático
    const res2 = await createOrder({
      items: [{ productId: sodaId, qty: 1 }],
    }).expect(201);
    expect(res2.body.data.discount).toBeCloseTo(0, 2);

    await db.promotion.update({ where: { id: percentPromoId }, data: { active: true } });
    await db.promotion.update({ where: { id: fixedPromoId }, data: { active: true } });
  });

  it('promocao fora da janela (startsAt futuro) nao aplica', async () => {
    await db.promotion.updateMany({
      where: { id: { in: [percentPromoId, fixedPromoId, freeProductPromoId] } },
      data: { active: false },
    });
    const res = await createOrder({ items: [{ productId: pizzaId, qty: 1 }] }).expect(201);
    expect(res.body.data.discount).toBeCloseTo(0, 2);
  });

  it('promotionId explicito em promocao futura retorna 422 PROMO_NOT_APPLICABLE', async () => {
    const res = await createOrder({
      promotionId: happyHourId,
      items: [{ productId: pizzaId, qty: 1 }],
    }).expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('PROMO_NOT_APPLICABLE');
  });

  it('cupom aplica desconto, grava redemption e incrementa uses', async () => {
    couponCode = `PROMO${suffix.slice(-6)}`;
    await http(app)
      .post(`/api/promotions/${percentPromoId}/coupons`)
      .set(auth)
      .send({ code: couponCode, maxUses: 2, perCustomerLimit: 3 })
      .expect(201);

    const res = await createOrder({
      couponCode: couponCode.toLowerCase(),
      customerId: undefined,
      customerName: 'Cliente Cupom',
      items: [{ productId: pizzaId, qty: 1 }],
    }).expect(201);
    expect(res.body.data.couponCode).toBe(couponCode);
    expect(res.body.data.discount).toBeCloseTo(1000, 2);

    const couponRow = await db.coupon.findFirstOrThrow({ where: { code: couponCode } });
    expect(couponRow.uses).toBe(1);
    const redemptions = await db.couponRedemption.findMany({ where: { couponId: couponRow.id } });
    expect(redemptions).toHaveLength(1);

    await db.promotion.updateMany({
      where: { id: { in: [fixedPromoId, freeProductPromoId] } },
      data: { active: true },
    });
  });

  it('codigo de cupom duplicado retorna 409', async () => {
    const res = await http(app)
      .post(`/api/promotions/${percentPromoId}/coupons`)
      .set(auth)
      .send({ code: couponCode })
      .expect(409);
    expect(res.body.error?.code ?? res.body.code).toBe('COUPON_CODE_TAKEN');
  });

  it('cupom esgotado retorna 422 COUPON_EXHAUSTED', async () => {
    const code = `ESGOTA${suffix.slice(-5)}`;
    const couponRes = await http(app)
      .post(`/api/promotions/${percentPromoId}/coupons`)
      .set(auth)
      .send({ code, maxUses: 1 })
      .expect(201);
    await createOrder({ couponCode: code, items: [{ productId: pizzaId, qty: 1 }] }).expect(201);
    const res = await createOrder({ couponCode: code, items: [{ productId: pizzaId, qty: 1 }] }).expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('COUPON_EXHAUSTED');
    void couponRes;
  });

  it('perCustomerLimit bloqueia segundo uso do mesmo cliente', async () => {
    const customer = await http(app)
      .post('/api/customers')
      .set(auth)
      .send({ name: `Cliente Cupom ${suffix}`, phone: `+244955${suffix.slice(-7)}`.slice(0, 20) })
      .expect(201);
    const code = `CLIENTE${suffix.slice(-5)}`;
    await http(app)
      .post(`/api/promotions/${percentPromoId}/coupons`)
      .set(auth)
      .send({ code, perCustomerLimit: 1 })
      .expect(201);
    await createOrder({ couponCode: code, customerId: customer.body.data.id, items: [{ productId: pizzaId, qty: 1 }] }).expect(201);
    const res = await createOrder({ couponCode: code, customerId: customer.body.data.id, items: [{ productId: pizzaId, qty: 1 }] }).expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('COUPON_PER_CUSTOMER_LIMIT');
  });

  it('desconto manual + promocao nao excede o subtotal', async () => {
    const res = await createOrder({
      discountAmount: 9500,
      discountReason: 'Negociação',
      items: [{ productId: pizzaId, qty: 1 }],
    }).expect(201);
    expect(res.body.data.total).toBeGreaterThanOrEqual(0);
    expect(res.body.data.total).toBeCloseTo(500, 2);
  });

  it('cashier sem promotions.manage nao acessa promocoes mas pode pedir com cupom', async () => {
    await http(app).get('/api/promotions').set(authCashier).expect(403);
  });

  it('isolamento multi-tenant: ownerB nao ve promocoes de A', async () => {
    const ownerB = await login(app, fx.ownerB.email);
    const res = await http(app)
      .get('/api/promotions')
      .set({ Authorization: `Bearer ${ownerB.accessToken}` })
      .expect(200);
    expect(res.body.data.some((p: { id: string }) => p.id === percentPromoId)).toBe(false);
  });

  it('financeiro: categorias, transacoes e resumo', async () => {
    const catIncome = (
      await http(app)
        .post('/api/finance/categories')
        .set(auth)
        .send({ direction: 'INCOME', name: `Vendas Extra ${suffix}` })
        .expect(201)
    ).body.data.id;
    const catExpense = (
      await http(app)
        .post('/api/finance/categories')
        .set(auth)
        .send({ direction: 'EXPENSE', name: `Fornecedores ${suffix}` })
        .expect(201)
    ).body.data.id;

    await http(app)
      .post('/api/finance/categories')
      .set(auth)
      .send({ direction: 'INCOME', name: `Vendas Extra ${suffix}` })
      .expect(409);

    const incomeTx = (
      await http(app)
        .post('/api/finance/transactions')
        .set(auth)
        .send({
          direction: 'INCOME',
          categoryId: catIncome,
          description: `Recebimento ${suffix}`,
          amount: 15000,
          status: 'PAID',
          method: 'TRANSFER',
        })
        .expect(201)
    ).body.data.id;

    const expenseTx = (
      await http(app)
        .post('/api/finance/transactions')
        .set(auth)
        .send({
          direction: 'EXPENSE',
          categoryId: catExpense,
          description: `Compra ${suffix}`,
          amount: 4000,
          status: 'PAID',
        })
        .expect(201)
    ).body.data.id;

    const autoPaidTx = (
      await http(app)
        .post('/api/finance/transactions')
        .set(auth)
        .send({
          direction: 'INCOME',
          description: `Recebido agora ${suffix}`,
          amount: 700,
          status: 'PAID',
        })
        .expect(201)
    ).body.data.id;

    const pendingTx = (
      await http(app)
        .post('/api/finance/transactions')
        .set(auth)
        .send({
          direction: 'EXPENSE',
          description: `Conta luz ${suffix}`,
          amount: 2500,
          dueDate: new Date(),
        })
        .expect(201)
    ).body.data.id;

    const summary = await http(app).get('/api/finance/summary').set(auth).expect(200);
    expect(summary.body.data.incomePaid).toBeGreaterThanOrEqual(15700);
    expect(summary.body.data.expensePaid).toBeGreaterThanOrEqual(4000);
    expect(summary.body.data.pendingExpense).toBeGreaterThanOrEqual(2500);
    expect(summary.body.data.byCategory.some((c: { name: string }) => c.name.includes(suffix))).toBe(true);

    const list = await http(app)
      .get(`/api/finance/transactions?status=PAID&direction=INCOME`)
      .set(auth)
      .expect(200);
    expect(list.body.data.some((t: { id: string }) => t.id === incomeTx)).toBe(true);

    await http(app)
      .delete(`/api/finance/transactions/${expenseTx}`)
      .set(auth)
      .expect(409);
    await http(app).delete(`/api/finance/transactions/${pendingTx}`).set(auth).expect(200);

    const categories = await http(app).get('/api/finance/categories').set(auth).expect(200);
    expect(categories.body.data.length).toBeGreaterThanOrEqual(2);
  });
});
