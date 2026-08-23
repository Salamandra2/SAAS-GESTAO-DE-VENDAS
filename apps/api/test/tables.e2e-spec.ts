import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Mesas - CRUD, transferência e unificação (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
  let auth: { Authorization: string };
  let productAId = '';
  let productIdsToDelete: string[] = [];
  let table1Id = '';
  let table2Id = '';
  let table3Id = '';
  let table4Id = '';

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const category = await db.category.create({
        data: { tenantId: fx.tenantAId, name: `cat-tables-${suffix}` },
      });
      const product = await db.product.create({
        data: { tenantId: fx.tenantAId, categoryId: category.id, name: 'Table Burger', price: 4000 },
      });
      productAId = product.id;
      productIdsToDelete = [productAId];

      const owner = await login(app, fx.ownerA.email);
      auth = { Authorization: `Bearer ${owner.accessToken}` };

      for (const name of ['Mesa T1', 'Mesa T2', 'Mesa T3', 'Mesa T4']) {
        const res = await http(app).post('/api/tables').set(auth).send({ name }).expect(201);
        if (name === 'Mesa T1') table1Id = res.body.data.id;
        if (name === 'Mesa T2') table2Id = res.body.data.id;
        if (name === 'Mesa T3') table3Id = res.body.data.id;
        if (name === 'Mesa T4') table4Id = res.body.data.id;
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

  it('CRUD com nomes únicos e reserva manual', async () => {
    const dup = await http(app)
      .post('/api/tables')
      .set(auth)
      .send({ name: 'Mesa T1' })
      .expect(409);
    expect(dup.body.error.code).toBe('TABLE_NAME_TAKEN');

    await http(app)
      .patch(`/api/tables/${table2Id}`)
      .set(auth)
      .send({ seats: 6 })
      .expect(200);

    await http(app)
      .patch(`/api/tables/${table2Id}`)
      .set(auth)
      .send({ status: 'RESERVED' })
      .expect(200);

    const list = await http(app).get('/api/tables').set(auth).expect(200);
    const t2 = list.body.data.find((t: { id: string }) => t.id === table2Id);
    expect(t2.seats).toBe(6);
    expect(t2.status).toBe('RESERVED');
    await http(app).patch(`/api/tables/${table2Id}`).set(auth).send({ status: 'FREE' }).expect(200);

    await http(app).delete(`/api/tables/${table2Id}`).set(auth).expect(200);
    const afterDelete = await http(app).get('/api/tables').set(auth).expect(200);
    expect(afterDelete.body.data.some((t: { id: string }) => t.id === table2Id)).toBe(false);
  });

  it('transferência move a comanda e atualiza status das mesas', async () => {
    const comanda = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ type: 'TABLE', tableId: table1Id, items: [{ productId: productAId, qty: 1 }] })
      .expect(201);

    await http(app)
      .post(`/api/tables/${table1Id}/transfer`)
      .set(auth)
      .send({ targetTableId: table1Id })
      .expect(400);

    const noOrder = await http(app)
      .post(`/api/tables/${table3Id}/transfer`)
      .set(auth)
      .send({ targetTableId: table1Id })
      .expect(409);
    expect(noOrder.body.error.code).toBe('TABLE_HAS_NO_OPEN_ORDER');

    await http(app)
      .post(`/api/tables/${table1Id}/transfer`)
      .set(auth)
      .send({ targetTableId: table3Id })
      .expect(201);

    const list = await http(app).get('/api/tables').set(auth).expect(200);
    const byId = new Map<string, { status: string; openOrdersCount: number }>(
      list.body.data.map((t: { id: string; status: string; openOrdersCount: number }) => [
        t.id,
        { status: t.status, openOrdersCount: t.openOrdersCount },
      ]),
    );
    expect(byId.get(table1Id)?.status).toBe('FREE');
    expect(byId.get(table3Id)?.status).toBe('OCCUPIED');

    void comanda;
  });

  it('unificação junta comandas na mesa principal e libera a secundária', async () => {
    await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ type: 'TABLE', tableId: table4Id, items: [{ productId: productAId, qty: 2 }] })
      .expect(201);

    const merged = await http(app)
      .post(`/api/tables/${table3Id}/merge`)
      .set(auth)
      .send({ sourceTableId: table4Id })
      .expect(201);
    expect(merged.body.data.movedOrderIds).toHaveLength(1);

    const same = await http(app)
      .post(`/api/tables/${table3Id}/merge`)
      .set(auth)
      .send({ sourceTableId: table3Id })
      .expect(400);
    expect(same.body.error.code).toBe('SAME_TABLE');

    const list = await http(app).get('/api/tables').set(auth).expect(200);
    const byId = new Map<string, { status: string; openOrdersCount: number }>(
      list.body.data.map((t: { id: string; status: string; openOrdersCount: number }) => [
        t.id,
        { status: t.status, openOrdersCount: t.openOrdersCount },
      ]),
    );
    expect(byId.get(table4Id)?.status).toBe('FREE');
    expect(byId.get(table3Id)?.openOrdersCount).toBe(2);
  });

  it('não permite remover mesa com comanda aberta', async () => {
    const res = await http(app).delete(`/api/tables/${table3Id}`).set(auth).expect(409);
    expect(res.body.error.code).toBe('TABLE_HAS_OPEN_ORDER');
  });

  it('mesas são isoladas por tenant', async () => {
    const ownerB = await login(app, fx.ownerB.email);
    const res = await http(app)
      .get('/api/tables')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .expect(200);
    expect(res.body.data.some((t: { id: string }) => t.id === table1Id)).toBe(false);
  });
});
