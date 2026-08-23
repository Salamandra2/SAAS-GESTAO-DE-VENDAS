import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Fluxo de pedidos - status, comanda, pagamento (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
  let productIdsToDelete: string[] = [];

  let auth: { Authorization: string };
  let productAId = '';
  let productBId = '';
  let table1Id = '';

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const category = await db.category.create({
        data: { tenantId: fx.tenantAId, name: `cat-flow-${suffix}` },
      });
      const productA = await db.product.create({
        data: { tenantId: fx.tenantAId, categoryId: category.id, name: 'Flow Burger', price: 5000 },
      });
      const productB = await db.product.create({
        data: { tenantId: fx.tenantAId, categoryId: category.id, name: 'Flow Fries', price: 2000 },
      });
      productAId = productA.id;
      productBId = productB.id;
      productIdsToDelete = [productAId, productBId];

      const owner = await login(app, fx.ownerA.email);
      auth = { Authorization: `Bearer ${owner.accessToken}` };

      await http(app)
        .post('/api/cash/sessions/open')
        .set(auth)
        .send({ initialAmount: 0 })
        .expect(201);

      const table = await http(app)
        .post('/api/tables')
        .set(auth)
        .send({ name: 'Mesa Flow 1', seats: 4 })
        .expect(201);
      table1Id = table.body.data.id;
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

  it('ciclo de status válido grava histórico; transição inválida é rejeitada', async () => {
    const created = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ items: [{ productId: productAId, qty: 1 }] })
      .expect(201);
    const orderId = created.body.data.id;

    await http(app)
      .patch(`/api/orders/${orderId}/status`)
      .set(auth)
      .send({ status: 'PREPARING' })
      .expect(200);
    await http(app)
      .patch(`/api/orders/${orderId}/status`)
      .set(auth)
      .send({ status: 'READY' })
      .expect(200);
    await http(app)
      .patch(`/api/orders/${orderId}/status`)
      .set(auth)
      .send({ status: 'COMPLETED' })
      .expect(200);

    const history = await db.orderStatusHistory.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((entry) => entry.toStatus)).toEqual(['PENDING', 'PREPARING', 'READY', 'COMPLETED']);

    await http(app)
      .patch(`/api/orders/${orderId}/status`)
      .set(auth)
      .send({ status: 'PREPARING' })
      .expect(409);

    const other = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ items: [{ productId: productAId, qty: 1 }] })
      .expect(201);
    const bad = await http(app)
      .patch(`/api/orders/${other.body.data.id}/status`)
      .set(auth)
      .send({ status: 'DELIVERED' })
      .expect(422);
    expect(bad.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('comanda de mesa: abre vazia, recebe itens e pagamento libera a mesa', async () => {
    const comanda = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ type: 'TABLE', tableId: table1Id })
      .expect(201);
    expect(comanda.body.data.status).toBe('PENDING');
    expect(comanda.body.data.total).toBe(0);

    const tablesAfterOpen = await http(app).get('/api/tables').set(auth).expect(200);
    const occupied = tablesAfterOpen.body.data.find((t: { id: string }) => t.id === table1Id);
    expect(occupied.status).toBe('OCCUPIED');

    await http(app)
      .post(`/api/orders/${comanda.body.data.id}/items`)
      .set(auth)
      .send({ items: [{ productId: productAId, qty: 2 }] })
      .expect(201);
    const added = await http(app)
      .post(`/api/orders/${comanda.body.data.id}/items`)
      .set(auth)
      .send({ items: [{ productId: productBId, qty: 1 }] })
      .expect(201);
    expect(added.body.data.total).toBe(12000);

    const paid = await http(app)
      .post(`/api/orders/${comanda.body.data.id}/payments`)
      .set(auth)
      .send({ payments: [{ method: 'CASH', amount: 12000, receivedAmount: 13000 }] })
      .expect(201);
    expect(paid.body.data.status).toBe('COMPLETED');
    expect(paid.body.data.changeDue).toBe(1000);

    const tablesAfterPay = await http(app).get('/api/tables').set(auth).expect(200);
    const freed = tablesAfterPay.body.data.find((t: { id: string }) => t.id === table1Id);
    expect(freed.status).toBe('FREE');
  });

  it('pagamento com cartão de valor errado retorna 422 PAYMENT_MISMATCH', async () => {
    const order = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ items: [{ productId: productAId, qty: 1 }] })
      .expect(201);
    const res = await http(app)
      .post(`/api/orders/${order.body.data.id}/payments`)
      .set(auth)
      .send({ payments: [{ method: 'CARD_CREDIT', amount: 999 }] })
      .expect(422);
    expect(res.body.error.code).toBe('PAYMENT_MISMATCH');
  });

  it('pedido TICKET recebe numeração de comanda própria', async () => {
    const ticket = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ type: 'TICKET', items: [{ productId: productBId, qty: 1 }] })
      .expect(201);
    expect(ticket.body.data.ticketNumber).toBeGreaterThan(0);
  });

  it('usuário sem orders.edit_items não altera status pela rota administrativa', async () => {
    await db.role.updateMany({
      where: { tenantId: fx.tenantAId, name: 'CASHIER' },
      data: { permissions: ['orders.view', 'kds.use'] },
    });

    const order = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ items: [{ productId: productAId, qty: 1 }] })
      .expect(201);

    const cashier = await login(app, fx.cashierA.email);
    const res = await http(app)
      .patch(`/api/orders/${order.body.data.id}/status`)
      .set('Authorization', `Bearer ${cashier.accessToken}`)
      .send({ status: 'PREPARING' })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');

    await db.role.updateMany({
      where: { tenantId: fx.tenantAId, name: 'CASHIER' },
      data: { permissions: ['pos.use', 'orders.view', 'customers.view'] },
    });
  });
});
