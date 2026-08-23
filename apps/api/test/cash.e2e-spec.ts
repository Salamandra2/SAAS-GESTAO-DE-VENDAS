import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Caixa (e2e)', () => {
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

  it('abre caixa, registra suprimento/sangria e fecha com diferença calculada', async () => {
    const owner = await login(app, fx.ownerA.email);
    const auth = { Authorization: `Bearer ${owner.accessToken}` };

    const opened = await http(app)
      .post('/api/cash/sessions/open')
      .set(auth)
      .send({ initialAmount: 10000 })
      .expect(201);
    const sessionId = opened.body.data.id;
    expect(opened.body.data.status).toBe('OPEN');

    await http(app).post('/api/cash/sessions/open').set(auth).send({ initialAmount: 1 }).expect(409);

    const supply = await http(app)
      .post(`/api/cash/sessions/${sessionId}/supplies`)
      .set(auth)
      .send({ amount: 5000, reason: 'Fundo de troco extra' })
      .expect(201);

    const withdrawal = await http(app)
      .post(`/api/cash/sessions/${sessionId}/withdrawals`)
      .set(auth)
      .send({ amount: 2000, reason: 'Pagamento fornecedor' })
      .expect(201);
    expect(withdrawal.body.data.type).toBe('WITHDRAWAL');

    const currentRes = await http(app).get('/api/cash/sessions/current').set(auth).expect(200);
    expect(currentRes.body.data.summary.initialAmount ?? Number(currentRes.body.data.initialAmount)).toBeTruthy();
    expect(currentRes.body.data.summary.supplies).toBe(Number(supply.body.data.amount));
    expect(currentRes.body.data.summary.expectedAmount).toBe(13000);

    const closed = await http(app)
      .post(`/api/cash/sessions/${sessionId}/close`)
      .set(auth)
      .send({ countedAmount: 12500 })
      .expect(201);
    expect(closed.body.data.difference).toBe(-500);
    expect(closed.body.data.status).toBe('CLOSED');
  });

  it('caixeiro sem cash.open recebe 403 ao abrir caixa', async () => {
    const cashier = await login(app, fx.cashierA.email);
    const res = await http(app)
      .post('/api/cash/sessions/open')
      .set('Authorization', `Bearer ${cashier.accessToken}`)
      .send({ initialAmount: 0 })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
