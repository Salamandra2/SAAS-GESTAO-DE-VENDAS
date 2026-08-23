import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('KDS - fila e avanço de status (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
  let auth: { Authorization: string };
  let productAId = '';
  let productIdsToDelete: string[] = [];
  const orderIds: string[] = [];

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const category = await db.category.create({
        data: { tenantId: fx.tenantAId, name: `cat-kds-${suffix}` },
      });
      const product = await db.product.create({
        data: { tenantId: fx.tenantAId, categoryId: category.id, name: 'KDS Burger', price: 3500 },
      });
      productAId = product.id;
      productIdsToDelete = [productAId];

      const owner = await login(app, fx.ownerA.email);
      auth = { Authorization: `Bearer ${owner.accessToken}` };

      for (let i = 0; i < 2; i++) {
        const res = await http(app)
          .post('/api/orders')
          .set(auth)
          .send({
            items: [
              { productId: productAId, qty: i + 1, notes: i === 0 ? 'sem cebola' : undefined },
            ],
          })
          .expect(201);
        orderIds.push(res.body.data.id);
      }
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

  it('fila retorna pedidos ativos com itens e notas', async () => {
    const queue = await http(app).get('/api/kds/orders').set(auth).expect(200);
    expect(Array.isArray(queue.body.data)).toBe(true);

    const ours = queue.body.data.filter((o: { id: string }) => orderIds.includes(o.id));
    expect(ours.length).toBe(2);
    const first = ours.find((o: { id: string }) => o.id === orderIds[0]);
    expect(first.items[0].notes).toBe('sem cebola');
    expect(Number(first.items[0].qty)).toBe(1);
  });

  it('avanço válido pela rota KDS; salto inválido é rejeitado', async () => {
    await http(app)
      .patch(`/api/kds/orders/${orderIds[0]}/status`)
      .set(auth)
      .send({ status: 'PREPARING' })
      .expect(200);

    const bad = await http(app)
      .patch(`/api/kds/orders/${orderIds[1]}/status`)
      .set(auth)
      .send({ status: 'COMPLETED' })
      .expect(422);
    expect(bad.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const queue = await http(app).get('/api/kds/orders').set(auth).expect(200);
    const first = queue.body.data.find((o: { id: string }) => o.id === orderIds[0]);
    expect(first.status).toBe('PREPARING');
  });

  it('pedido concluído sai da fila', async () => {
    await http(app).patch(`/api/kds/orders/${orderIds[0]}/status`).set(auth).send({ status: 'READY' }).expect(200);
    await http(app)
      .patch(`/api/kds/orders/${orderIds[0]}/status`)
      .set(auth)
      .send({ status: 'COMPLETED' })
      .expect(200);

    const queue = await http(app).get('/api/kds/orders').set(auth).expect(200);
    expect(queue.body.data.some((o: { id: string }) => o.id === orderIds[0])).toBe(false);
    expect(queue.body.data.some((o: { id: string }) => o.id === orderIds[1])).toBe(true);
  });

  it('cozinha com kds.use acessa a fila mas não cancela pedidos', async () => {
    await db.role.updateMany({
      where: { tenantId: fx.tenantAId, name: 'CASHIER' },
      data: { permissions: ['orders.view', 'kds.use'] },
    });
    const kitchen = await login(app, fx.cashierA.email);
    const kitchenAuth = { Authorization: `Bearer ${kitchen.accessToken}` };

    await http(app).get('/api/kds/orders').set(kitchenAuth).expect(200);

    await http(app)
      .post(`/api/orders/${orderIds[1]}/items`)
      .set(kitchenAuth)
      .send({ items: [{ productId: productAId, qty: 1 }] })
      .expect(403);

    await http(app)
      .patch(`/api/orders/${orderIds[1]}/cancel`)
      .set(kitchenAuth)
      .send({ reason: 'teste' })
      .expect(403);

    await db.role.updateMany({
      where: { tenantId: fx.tenantAId, name: 'CASHIER' },
      data: { permissions: ['pos.use', 'orders.view', 'customers.view'] },
    });
  });
});
