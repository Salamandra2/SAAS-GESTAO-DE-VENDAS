import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Clientes e delivery (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;

  let auth: { Authorization: string };
  let authCashier: { Authorization: string };
  let customerId = '';
  let addressId = '';
  let zoneId = '';
  let zoneFreeId = '';
  let zoneMinId = '';
  let productId = '';
  let orderId = '';

  async function createAddress(isDefault: boolean, deliveryZoneId: string | null) {
    const res = await http(app)
      .post(`/api/customers/${customerId}/addresses`)
      .set(auth)
      .send({
        street: `Rua ${suffix} ${isDefault ? 'A' : 'B'}`,
        number: '123',
        district: 'Centro',
        isDefault,
        ...(deliveryZoneId ? { deliveryZoneId } : {}),
      })
      .expect(201);
    return res.body.data as { id: string };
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
        .send({ name: `Delivery Cat ${suffix}` })
        .expect(201);
      const categoryId = category.body.data.id;

      const product = await http(app)
        .post('/api/products')
        .set(auth)
        .send({ categoryId, name: `Pizza Delivery ${suffix}`, price: 8000 })
        .expect(201);
      productId = product.body.data.id;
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

  it('cria cliente', async () => {
    const res = await http(app)
      .post('/api/customers')
      .set(auth)
      .send({ name: `Cliente ${suffix}`, phone: `+244923${suffix.slice(-7)}` })
      .expect(201);
    customerId = res.body.data.id;
    expect(customerId).toBeTruthy();
  });

  it('telefone duplicado retorna 409 PHONE_TAKEN', async () => {
    const phone = `+244977${suffix.slice(-7)}`;
    await http(app).post('/api/customers').set(auth).send({ name: 'Primeiro', phone }).expect(201);
    const res = await http(app)
      .post('/api/customers')
      .set(auth)
      .send({ name: 'Segundo', phone })
      .expect(409);
    expect(res.body.error?.code ?? res.body.code).toBe('PHONE_TAKEN');
  });

  it('lista clientes com busca', async () => {
    const res = await http(app)
      .get(`/api/customers?search=${encodeURIComponent(`Cliente ${suffix}`)}`)
      .set(auth)
      .expect(200);
    expect(res.body.data.some((c: { id: string }) => c.id === customerId)).toBe(true);
  });

  it('enderecos do cliente com isDefault exclusivo', async () => {
    const zone = await http(app)
      .post('/api/delivery/zones')
      .set(auth)
      .send({ name: `Zona A ${suffix}`, fee: 500 })
      .expect(201);
    zoneId = zone.body.data.id;
    addressId = (await createAddress(true, zoneId)).id;

    const second = await createAddress(true, null);

    const detail = await http(app).get(`/api/customers/${customerId}`).set(auth).expect(200);
    const defaults = detail.body.data.addresses.filter((a: { isDefault: boolean }) => a.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].id).toBe(second.id);
  });

  it('cria zonas e valida freeAbove > fee', async () => {
    zoneFreeId = (
      await http(app)
        .post('/api/delivery/zones')
        .set(auth)
        .send({ name: `Zona Free ${suffix}`, fee: 700, freeAbove: 10000 })
        .expect(201)
    ).body.data.id;
    zoneMinId = (
      await http(app)
        .post('/api/delivery/zones')
        .set(auth)
        .send({ name: `Zona Min ${suffix}`, fee: 300, minOrderValue: 9000 })
        .expect(201)
    ).body.data.id;

    const res = await http(app)
      .post('/api/delivery/zones')
      .set(auth)
      .send({ name: `Zona Inválida ${suffix}`, fee: 500, freeAbove: 500 })
      .expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('VALIDATION_ERROR');
  });

  it('nome de zona duplicado retorna 409', async () => {
    const res = await http(app)
      .post('/api/delivery/zones')
      .set(auth)
      .send({ name: `Zona A ${suffix}`, fee: 100 })
      .expect(409);
    expect(res.body.error?.code ?? res.body.code).toBe('ZONE_NAME_TAKEN');
  });

  it('delivery exige cliente e zona (400)', async () => {
    const res = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({ type: 'DELIVERY', items: [{ productId, qty: 1 }] })
      .expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('VALIDATION_ERROR');
  });

  it('cliente sem endereco bloqueia pedido DELIVERY', async () => {
    const noAddr = await http(app)
      .post('/api/customers')
      .set(auth)
      .send({ name: `Sem Endereco ${suffix}`, phone: `+244911${suffix.slice(-7)}` })
      .expect(201);
    const res = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({
        type: 'DELIVERY',
        customerId: noAddr.body.data.id,
        deliveryZoneId: zoneId,
        items: [{ productId, qty: 1 }],
      })
      .expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('ADDRESS_REQUIRED');
  });

  it('zona abaixo do minimo bloqueia com BELOW_MIN_ORDER', async () => {
    const res = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({
        type: 'DELIVERY',
        customerId,
        deliveryZoneId: zoneMinId,
        items: [{ productId, qty: 1 }],
      })
      .expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('BELOW_MIN_ORDER');
  });

  it('pedido DELIVERY aplica taxa e grava snapshot de endereco', async () => {
    const res = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({
        type: 'DELIVERY',
        customerId,
        addressId,
        deliveryZoneId: zoneId,
        customerName: `Cliente ${suffix}`,
        items: [{ productId, qty: 1 }],
      })
      .expect(201);
    expect(res.body.data.type).toBe('DELIVERY');
    expect(res.body.data.deliveryFee).toBeCloseTo(500, 2);
    expect(res.body.data.total).toBeCloseTo(8500, 2);
    orderId = res.body.data.id;

    const row = await db.order.findFirstOrThrow({ where: { id: orderId } });
    const addr = row.deliveryAddress as Record<string, unknown> | null;
    expect(String(addr?.['street'])).toContain(suffix);
    expect(row.customerId).toBe(customerId);
    expect(row.deliveryZoneId).toBe(zoneId);
  });

  it('freeAbove isenta taxa quando subtotal atinge o limite', async () => {
    const res = await http(app)
      .post('/api/orders')
      .set(auth)
      .send({
        type: 'DELIVERY',
        customerId,
        deliveryZoneId: zoneFreeId,
        items: [{ productId, qty: 2 }],
      })
      .expect(201);
    expect(res.body.data.deliveryFee).toBeCloseTo(0, 2);
    expect(res.body.data.total).toBeCloseTo(16000, 2);
  });

  it('atribui entregador com permissao (*) ao pedido', async () => {
    const res = await http(app)
      .patch(`/api/orders/${orderId}/courier`)
      .set(auth)
      .send({ courierId: fx.ownerA.id })
      .expect(200);
    expect(res.body.data.courierId).toBe(fx.ownerA.id);
  });

  it('entregador sem permissao delivery.deliver e rejeitado', async () => {
    const res = await http(app)
      .patch(`/api/orders/${orderId}/courier`)
      .set(auth)
      .send({ courierId: fx.cashierA.id })
      .expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('INVALID_COURIER');
  });

  it('cashier sem delivery.manage nao cria zonas mas ve clientes', async () => {
    await http(app)
      .post('/api/delivery/zones')
      .set(authCashier)
      .send({ name: 'Hackeada', fee: 1 })
      .expect(403);
    await http(app).get('/api/customers').set(authCashier).expect(200);
  });

  it('isolamento multi-tenant em clientes e zonas', async () => {
    const ownerB = await login(app, fx.ownerB.email);
    const authB = { Authorization: `Bearer ${ownerB.accessToken}` };
    await http(app).get(`/api/customers/${customerId}`).set(authB).expect(404);
    await http(app).patch(`/api/delivery/zones/${zoneId}`).set(authB).send({ fee: 1 }).expect(404);
  });
});
