import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Produtos, ficha tecnica e estoque (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;

  let auth: { Authorization: string };
  let authCashier: { Authorization: string };
  let authB: { Authorization: string };
  let categoryId = '';
  let burgerId = '';
  let bunId = '';
  let meatId = '';

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const owner = await login(app, fx.ownerA.email);
      auth = { Authorization: `Bearer ${owner.accessToken}` };
      const cashier = await login(app, fx.cashierA.email);
      authCashier = { Authorization: `Bearer ${cashier.accessToken}` };
      const ownerB = await login(app, fx.ownerB.email);
      authB = { Authorization: `Bearer ${ownerB.accessToken}` };

      await http(app)
        .post('/api/cash/sessions/open')
        .set(auth)
        .send({ initialAmount: 0 })
        .expect(201);

      const category = await http(app)
        .post('/api/products/categories')
        .set(auth)
        .send({ name: `Burgers ${suffix}` })
        .expect(201);
      categoryId = category.body.data.id;

      const bun = await http(app)
        .post('/api/inventory/items')
        .set(auth)
        .send({ name: `Pao brioche ${suffix}`, unit: 'UN', currentQty: 20, minQty: 5, maxQty: 50, unitCost: 5 })
        .expect(201);
      bunId = bun.body.data.id;

      const meat = await http(app)
        .post('/api/inventory/items')
        .set(auth)
        .send({ name: `Carne bovina ${suffix}`, unit: 'KG', currentQty: 10, minQty: 2, unitCost: 40 })
        .expect(201);
      meatId = meat.body.data.id;

      const burger = await http(app)
        .post('/api/products')
        .set(auth)
        .send({
          categoryId,
          name: `Smash Burger ${suffix}`,
          price: 5000,
          promoPrice: 4500,
          sku: `SMASH-${suffix}`,
          trackStock: true,
        })
        .expect(201);
      burgerId = burger.body.data.id;

      const recipe = await http(app)
        .put(`/api/products/${burgerId}/recipe`)
        .set(auth)
        .send({
          name: 'Smash padrao',
          items: [
            { ingredientId: bunId, qty: 1 },
            { ingredientId: meatId, qty: 0.15 },
          ],
        })
        .expect(200);
      expect(recipe.body.data.totalCost).toBeCloseTo(11, 2);
    },
    120_000,
  );

  afterAll(async () => {
    await app?.close();
    if (fx) {
      await cleanupFixtures(fx);
    }
  });

  it('categoria duplicada retorna 409; categoria em uso nao pode ser removida', async () => {
    await http(app)
      .post('/api/products/categories')
      .set(auth)
      .send({ name: `Burgers ${suffix}` })
      .expect(409);
    await http(app)
      .delete(`/api/products/categories/${categoryId}`)
      .set(auth)
      .expect(409);
  });

  it('promoPrice maior que preco e rejeitado na validacao', async () => {
    await http(app)
      .post('/api/products')
      .set(auth)
      .send({ name: `Invalido ${suffix}`, price: 1000, promoPrice: 2000 })
      .expect(400);
  });

  it('SKU duplicado retorna 409 SKU_TAKEN', async () => {
    const res = await http(app)
      .post('/api/products')
      .set(auth)
      .send({ name: `Outro ${suffix}`, price: 1000, sku: `SMASH-${suffix}` })
      .expect(409);
    expect(res.body.error.code).toBe('SKU_TAKEN');
  });

  it('listagem de produtos inclui categoria e contagem da receita', async () => {
    const res = await http(app)
      .get(`/api/products?search=Smash`)
      .set(auth)
      .expect(200);
    const row = res.body.data.find((p: { id: string }) => p.id === burgerId);
    expect(row).toBeDefined();
    expect(row.category.name).toBe(`Burgers ${suffix}`);
    expect(row.recipeItemsCount).toBe(2);
    expect(row.promoPrice).toBe(4500);
  });

  it('ficha tecnica calcula custo por linha e total', async () => {
    const res = await http(app)
      .get(`/api/products/${burgerId}/recipe`)
      .set(auth)
      .expect(200);
    const items = res.body.data.items;
    const bunLine = items.find((i: { ingredientId: string }) => i.ingredientId === bunId);
    const meatLine = items.find((i: { ingredientId: string }) => i.ingredientId === meatId);
    expect(bunLine.lineCost).toBe(5);
    expect(meatLine.unit).toBe('KG');
    expect(meatLine.lineCost).toBeCloseTo(6, 2);
    expect(res.body.data.totalCost).toBeCloseTo(11, 2);
  });

  it('receita com ingrediente inexistente retorna 404 INGREDIENT_NOT_FOUND', async () => {
    await http(app)
      .put(`/api/products/${burgerId}/recipe`)
      .set(auth)
      .send({
        name: 'Ruim',
        items: [{ ingredientId: '00000000-0000-7000-8000-000000000000', qty: 1 }],
      })
      .expect(404);
  });

  it('movimento IN atualiza custo medio ponderado', async () => {
    const res = await http(app)
      .post(`/api/inventory/items/${meatId}/movements`)
      .set(auth)
      .send({ type: 'IN', qty: 10, unitCost: 50, reason: 'Compra fornecedor' })
      .expect(201);
    expect(res.body.data.currentQty).toBe(20);
    expect(res.body.data.unitCost).toBe(45);
  });

  it('ajuste por contagem grava delta e exige motivo', async () => {
    await http(app)
      .post(`/api/inventory/items/${bunId}/movements`)
      .set(auth)
      .send({ type: 'ADJUSTMENT', countedQty: 18 })
      .expect(400);

    const res = await http(app)
      .post(`/api/inventory/items/${bunId}/movements`)
      .set(auth)
      .send({ type: 'ADJUSTMENT', countedQty: 18, reason: 'Contagem fisica' })
      .expect(201);
    expect(res.body.data.currentQty).toBe(18);
    expect(res.body.data.delta).toBe(-2);
  });

  it('alertas listam apenas itens abaixo do minimo ou em ruptura', async () => {
    const res = await http(app)
      .get('/api/inventory/alerts')
      .set(auth)
      .expect(200);
    const ids = res.body.data.map((a: { id: string }) => a.id);
    expect(ids).not.toContain(bunId);
    expect(ids).not.toContain(meatId);
  });

  it('venda paga deduz ingredientes via receita e registra movimentos SALE', async () => {
    const created = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({
        items: [{ productId: burgerId, qty: 2 }],
        payments: [{ method: 'CASH', amount: 9000, receivedAmount: 10000 }],
      })
      .expect(201);
    expect(created.body.data.status).toBe('COMPLETED');

    const bun = await db.inventoryItem.findFirstOrThrow({ where: { id: bunId } });
    const meat = await db.inventoryItem.findFirstOrThrow({ where: { id: meatId } });
    expect(Number(bun.currentQty)).toBe(16);
    expect(Number(meat.currentQty)).toBeCloseTo(19.7, 3);

    const sales = await db.inventoryMovement.findMany({
      where: { itemId: { in: [bunId, meatId] }, type: 'SALE', refType: 'ORDER', refId: created.body.data.id },
    });
    expect(sales).toHaveLength(2);
    const bunSale = sales.find((s) => s.itemId === bunId);
    const meatSale = sales.find((s) => s.itemId === meatId);
    expect(Number(bunSale?.qty ?? 0)).toBe(2);
    expect(Number(meatSale?.qty ?? 0)).toBeCloseTo(0.3, 3);
  });

  it('modo estrito bloqueia pagamento sem estoque com INSUFFICIENT_STOCK', async () => {
    await db.tenant.update({
      where: { id: fx.tenantAId },
      data: { settings: { strictStock: true } },
    });

    const created = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ items: [{ productId: burgerId, qty: 999 }] })
      .expect(201);
    expect(created.body.data.status).toBe('PENDING');

    const res = await http(app)
      .post(`/api/orders/${created.body.data.id}/payments`)
      .set(auth)
      .send({ payments: [{ method: 'CARD_CREDIT', amount: created.body.data.total }] })
      .expect(422);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');

    await db.tenant.update({
      where: { id: fx.tenantAId },
      data: { settings: {} },
    });
  });

  it('caixa sem permissao products.view recebe 403; tenants ficam isolados', async () => {
    await http(app)
      .get('/api/products')
      .set(authCashier)
      .expect(403);

    const resB = await http(app)
      .get(`/api/products?search=Smash`)
      .set(authB)
      .expect(200);
    expect(resB.body.data).toHaveLength(0);
  });
});
