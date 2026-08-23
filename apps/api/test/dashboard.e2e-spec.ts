import { INestApplication } from '@nestjs/common';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Dashboard (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();
    },
    120_000,
  );

  afterAll(async () => {
    await app?.close();
    if (fx) await cleanupFixtures(fx);
  });

  it('owner recebe resumo com estrutura completa', async () => {
    const { accessToken } = await login(app, fx.ownerA.email);
    const res = await http(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const body = res.body.data;
    expect(body.metrics).toHaveProperty('revenueToday');
    expect(body.metrics).toHaveProperty('ordersToday');
    expect(body.metrics).toHaveProperty('avgTicket');
    expect(Array.isArray(body.series)).toBe(true);
    expect(body.series).toHaveLength(7);
    expect(Array.isArray(body.topProducts)).toBe(true);
    expect(Array.isArray(body.recentOrders)).toBe(true);

    for (const point of body.series) {
      expect(point).toHaveProperty('date');
      expect(point).toHaveProperty('revenue');
      expect(point).toHaveProperty('count');
    }
  });

  it('caixa sem permissão orders.view recebe 403', async () => {
    const db = (await import('../src/prisma/tenant-extension')).createTenantAwareClient();
    await db.role.update({
      where: { id: (
        await db.role.findFirstOrThrow({ where: { tenantId: fx.tenantAId, name: 'CASHIER' } })
      ).id },
      data: { permissions: ['pos.use'] },
    });
    await db.$disconnect();

    const { accessToken } = await login(app, fx.cashierA.email);
    const res = await http(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
