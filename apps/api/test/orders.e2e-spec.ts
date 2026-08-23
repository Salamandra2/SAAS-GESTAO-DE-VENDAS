import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('PDV - Pedidos (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  let productAId = '';
  let productBId = '';
  let productTenantBId = '';
  let productIdsToDelete: string[] = [];
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const category = await db.category.create({
        data: { tenantId: fx.tenantAId, name: `cat-${suffix}` },
      });
      const productA = await db.product.create({
        data: { tenantId: fx.tenantAId, categoryId: category.id, name: 'Produto A', price: 5000 },
      });
      const productB = await db.product.create({
        data: { tenantId: fx.tenantAId, categoryId: category.id, name: 'Produto B', price: 2000 },
      });
      productAId = productA.id;
      productBId = productB.id;
      productIdsToDelete = [productAId, productBId];
      await db.role.updateMany({
        where: { tenantId: fx.tenantAId, name: 'CASHIER' },
        data: { permissions: ['pos.use', 'orders.view', 'orders.create'] },
      });

      const categoryB = await db.category.create({
        data: { tenantId: fx.tenantBId, name: `cat-b-${suffix}` },
      });
      const productB1 = await db.product.create({
        data: { tenantId: fx.tenantBId, categoryId: categoryB.id, name: 'Produto Tenant B', price: 3000 },
      });
      productTenantBId = productB1.id;
      productIdsToDelete.push(productB1.id);
    },
    120_000,
  );

  afterAll(async () => {
    await app?.close();
    if (fx) {
      await db.orderItem.deleteMany({ where: { productId: { in: productIdsToDelete } } });
      await db.product.deleteMany({ where: { id: { in: productIdsToDelete } } });
      await cleanupFixtures(fx);
    }
  });

  it('fluxo completo: caixa aberto + venda em dinheiro com troco', async () => {
    const owner = await login(app, fx.ownerA.email);
    const auth = { Authorization: `Bearer ${owner.accessToken}` };

    const session = await http(app)
      .post('/api/cash/sessions/open')
      .set(auth)
      .send({ initialAmount: 0 })
      .expect(201);

    const res = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({
        type: 'COUNTER',
        items: [
          { productId: productAId, qty: 1 },
          { productId: productBId, qty: 3 },
        ],
        payments: [{ method: 'CASH', amount: 11000, receivedAmount: 15000 }],
      })
      .expect(201);

    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.data.total).toBe(11000);
    expect(res.body.data.changeDue).toBe(4000);
    expect(res.body.data.number).toBeGreaterThan(0);
    expect(res.body.data.items).toHaveLength(2);

    await http(app).post(`/api/cash/sessions/${session.body.data.id}/close`).set(auth).send({ countedAmount: 11000 }).expect(201);
  });

  it('venda em dinheiro sem caixa aberto retorna 422 CASH_SESSION_REQUIRED', async () => {
    const ownerB = await login(app, fx.ownerB.email);
    const res = await http(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .send({
        items: [{ productId: productTenantBId, qty: 1 }],
        payments: [{ method: 'CASH', amount: 3000 }],
      })
      .expect(422);
    expect(res.body.error.code).toBe('CASH_SESSION_REQUIRED');
  });

  it('pedido sem pagamento fica PENDING e pode ser cancelado', async () => {
    const owner = await login(app, fx.ownerA.email);
    const auth = { Authorization: `Bearer ${owner.accessToken}` };

    const created = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ type: 'TAKEAWAY', items: [{ productId: productBId, qty: 2 }] })
      .expect(201);
    expect(created.body.data.status).toBe('PENDING');

    await http(app)
      .patch(`/api/orders/${created.body.data.id}/cancel`)
      .set(auth)
      .send({ reason: 'Cliente desistiu' })
      .expect(200);

    await http(app)
      .patch(`/api/orders/${created.body.data.id}/cancel`)
      .set(auth)
      .send({ reason: 'Novamente' })
      .expect(409);
  });

  it('caixeiro sem permissão de desconto recebe 403', async () => {
    const cashier = await login(app, fx.cashierA.email);
    const res = await http(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${cashier.accessToken}`)
      .send({
        items: [{ productId: productAId, qty: 1 }],
        discountAmount: 500,
        discountReason: 'Cortesia',
      })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('desconto maior que o subtotal retorna 422', async () => {
    const owner = await login(app, fx.ownerA.email);
    const res = await http(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        items: [{ productId: productAId, qty: 1 }],
        discountAmount: 99999,
        discountReason: 'Teste',
      })
      .expect(422);
    expect(res.body.error.code).toBe('DISCOUNT_EXCEEDS_TOTAL');
  });

  it('produto inexistente retorna 400 PRODUCT_NOT_FOUND', async () => {
    const owner = await login(app, fx.ownerA.email);
    const res = await http(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        items: [{ productId: '00000000-0000-7000-8000-000000000000', qty: 1 }],
      })
      .expect(400);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('GET /orders/:id retorna detalhes isolado por tenant', async () => {
    const owner = await login(app, fx.ownerA.email);
    const auth = { Authorization: `Bearer ${owner.accessToken}` };

    const created = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ items: [{ productId: productAId, qty: 2 }] })
      .expect(201);

    const detail = await http(app).get(`/api/orders/${created.body.data.id}`).set(auth).expect(200);
    expect(detail.body.data.items[0].name).toBe('Produto A');

    const ownerB = await login(app, fx.ownerB.email);
    await http(app)
      .get(`/api/orders/${created.body.data.id}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .expect(404);
  });

  it('GET /pos/products lista apenas produtos ativos do tenant', async () => {
    const owner = await login(app, fx.ownerA.email);
    const res = await http(app)
      .get('/api/pos/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
  });
});
