import { INestApplication } from '@nestjs/common';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Auth e multi-tenancy (e2e)', () => {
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

  it('GET /api/health é público', async () => {
    const res = await http(app).get('/api/health').expect(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('GET /api/auth/me sem token retorna 401', async () => {
    await http(app).get('/api/auth/me').expect(401);
  });

  it('login com senha errada retorna 401 genérico', async () => {
    const res = await http(app)
      .post('/api/auth/login')
      .send({ email: fx.ownerA.email, password: 'SenhaErrada1!' })
      .expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('login válido retorna access token e usuário com permissões', async () => {
    const result = await login(app, fx.ownerA.email);
    expect(result.accessToken).toBeTruthy();
    expect(result.body.user.role.permissions).toEqual(['*']);
    expect(result.body.user.email).toBe(fx.ownerA.email);
  });

  it('GET /auth/me retorna dados do tenant correto', async () => {
    const { accessToken } = await login(app, fx.ownerA.email);
    const res = await http(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body.data.tenant.id).toBe(fx.tenantAId);
    expect(res.body.data.role.name).toBe('OWNER');
  });

  it('usuário sem permissão recebe 403 em rota protegida', async () => {
    const { accessToken } = await login(app, fx.cashierA.email);
    const res = await http(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('owner cria usuário; listagem contém apenas usuários do próprio tenant', async () => {
    const { accessToken } = await login(app, fx.ownerA.email);

    const rolesRes = await http(app)
      .get('/api/roles')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const cashierRole = rolesRes.body.data.find((r: any) => r.name === 'CASHIER');
    expect(cashierRole).toBeTruthy();

    const created = await http(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Novo Caixa',
        email: `novo-caixa-${Date.now()}@test.local`,
        password: 'SenhaForte123',
        roleId: cashierRole.id,
      })
      .expect(201);
    expect(created.body.data.id).toBeTruthy();

    const list = await http(app)
      .get('/api/users?perPage=100')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const emails = list.body.data.map((u: any) => u.email);
    expect(emails).toContain(created.body.data.email);
    expect(emails).not.toContain(fx.ownerB.email);
  });

  it('isolamento: owner do tenant A não vê usuário do tenant B (404)', async () => {
    const { accessToken } = await login(app, fx.ownerA.email);
    const res = await http(app)
      .get(`/api/users/${fx.ownerB.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('refresh rotativo: reuso do token antigo revoga todas as sessões', async () => {
    const first = await login(app, fx.ownerB.email);
    expect(first.refreshTokenCookie).toBeTruthy();

    const rotated = await http(app)
      .post('/api/auth/refresh')
      .set('Cookie', first.refreshTokenCookie!)
      .expect(200);
    expect(rotated.body.data.accessToken).toBeTruthy();
    const newCookie = rotated.headers['set-cookie'][0] as string;

    const reuse = await http(app)
      .post('/api/auth/refresh')
      .set('Cookie', first.refreshTokenCookie!)
      .expect(401);
    expect(reuse.body.error.code).toBe('REFRESH_REUSE');

    const meWithOldAccess = await login(app, fx.ownerA.email);
    void meWithOldAccess;

    const secondSessionAccess = rotated.body.data.accessToken;
    await http(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${secondSessionAccess}`)
      .expect(401);

    expect(newCookie).toBeTruthy();
  });

  it('logout encerra a sessão atual', async () => {
    const session = await login(app, fx.ownerB.email);

    await http(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(204);

    const refreshAfterLogout = await http(app)
      .post('/api/auth/refresh')
      .set('Cookie', session.refreshTokenCookie!)
      .expect(401);
    expect(refreshAfterLogout.body.success).toBe(false);
  });
});
