import { INestApplication } from '@nestjs/common';
import { createTenantAwareClient } from '../src/prisma/tenant-extension';
import { createTestApp, http, login } from './support/app';
import { cleanupFixtures, seedFixtures, TestFixtures } from './support/fixtures';

describe('Cardapio digital publico (e2e)', () => {
  let app: INestApplication;
  let fx: TestFixtures;
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;

  let auth: { Authorization: string };
  let authCashier: { Authorization: string };
  let slugA = '';
  let burgerId = '';
  let comboId = '';
  let donenessGroupId = '';
  let addonsGroupId = '';
  let saucesGroupId = '';
  let optRare = '';
  let optMedium = '';
  let optWellDone = '';
  let optCheese = '';
  let optBacon = '';
  let optKetchup = '';
  let optBarbecue = '';
  let tableToken = '';

  async function createGroup(productId: string, body: Record<string, unknown>) {
    const res = await http(app)
      .post(`/api/products/${productId}/options/groups`)
      .set(auth)
      .send(body)
      .expect(201);
    return res.body.data.id as string;
  }

  async function createOption(groupId: string, body: Record<string, unknown>) {
    const res = await http(app)
      .post(`/api/products/options/groups/${groupId}/options`)
      .set(auth)
      .send(body)
      .expect(201);
    return res.body.data.id as string;
  }

  beforeAll(
    async () => {
      app = await createTestApp();
      fx = await seedFixtures();

      const owner = await login(app, fx.ownerA.email);
      auth = { Authorization: `Bearer ${owner.accessToken}` };
      const cashier = await login(app, fx.cashierA.email);
      authCashier = { Authorization: `Bearer ${cashier.accessToken}` };

      const tenantA = await db.tenant.findFirstOrThrow({ where: { id: fx.tenantAId } });
      slugA = tenantA.slug;

      const category = await http(app)
        .post('/api/products/categories')
        .set(auth)
        .send({ name: `Digital ${suffix}` })
        .expect(201);

      const burger = await http(app)
        .post('/api/products')
        .set(auth)
        .send({ categoryId: category.body.data.id, name: `Digital Burger ${suffix}`, price: 5000 })
        .expect(201);
      burgerId = burger.body.data.id;

      const combo = await http(app)
        .post('/api/products')
        .set(auth)
        .send({ categoryId: category.body.data.id, name: `Combo Digital ${suffix}`, price: 7000 })
        .expect(201);
      comboId = combo.body.data.id;

      donenessGroupId = await createGroup(burgerId, {
        name: 'Ponto da carne',
        selection: 'SINGLE',
        required: true,
        minSelect: 1,
        maxSelect: 1,
        position: 1,
      });
      [optRare, optMedium, optWellDone] = await Promise.all([
        createOption(donenessGroupId, { name: 'Mal passado', position: 1 }),
        createOption(donenessGroupId, { name: 'Ao ponto', isDefault: true, position: 2 }),
        createOption(donenessGroupId, { name: 'Bem passado', position: 3 }),
      ]);

      addonsGroupId = await createGroup(burgerId, {
        name: 'Adicionais',
        selection: 'MULTIPLE',
        required: false,
        position: 2,
      });
      optCheese = await createOption(addonsGroupId, { name: 'Queijo extra', extraPrice: 300 });
      optBacon = await createOption(addonsGroupId, { name: 'Bacon extra', extraPrice: 400 });

      saucesGroupId = await createGroup(burgerId, {
        name: 'Molhos',
        selection: 'MULTIPLE',
        required: false,
        maxSelect: 2,
        position: 3,
      });
      optKetchup = await createOption(saucesGroupId, { name: 'Ketchup', extraPrice: 100 });
      optBarbecue = await createOption(saucesGroupId, { name: 'Barbecue', extraPrice: 150 });
      await createOption(saucesGroupId, { name: 'Maionese', extraPrice: 100 });

      const table = await http(app)
        .post('/api/tables')
        .set(auth)
        .send({ name: `Mesa Digital ${suffix}`, seats: 4 })
        .expect(201);
      const tableRow = await db.diningTable.findFirstOrThrow({ where: { id: table.body.data.id } });
      tableToken = tableRow.qrToken;
    },
    120_000,
  );

  afterAll(async () => {
    await app?.close();
    if (fx) {
      await cleanupFixtures(fx);
    }
  });

  it('menu publico retorna categorias, produtos e grupos de opcoes sem autenticacao', async () => {
    const res = await http(app).get(`/api/public/menu?slug=${slugA}`).expect(200);
    expect(res.body.data.tenant.slug).toBe(slugA);
    const products = res.body.data.categories.flatMap((c: { products: unknown[] }) => c.products);
    const burger = products.find((p: { id: string }) => p.id === burgerId);
    expect(burger.price).toBe(5000);
    expect(burger.optionGroups).toHaveLength(3);
    const doneness = burger.optionGroups.find((g: { id: string }) => g.id === donenessGroupId);
    expect(doneness.required).toBe(true);
    expect(doneness.options).toHaveLength(3);
  });

  it('slug desconhecido retorna 404 MENU_NOT_FOUND', async () => {
    const res = await http(app).get('/api/public/menu?slug=nao-existe-xyz').expect(404);
    expect(res.body.code ?? res.body.error?.code).toBe('MENU_NOT_FOUND');
  });

  it('pedido publico com opcoes calcula preco com adicionais e grava snapshot', async () => {
    const res = await http(app)
      .post('/api/public/orders')
      .send({
        slug: slugA,
        type: 'TAKEAWAY',
        customerName: 'Cliente Web',
        items: [{ productId: burgerId, qty: 2, optionIds: [optRare, optCheese] }],
      })
      .expect(201);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.total).toBeCloseTo(5300 * 2, 2);
    expect(res.body.data.items[0].unitPrice).toBeCloseTo(5300, 2);

    const detail = await http(app).get(`/api/orders/${res.body.data.id}`).set(auth).expect(200);
    const options = detail.body.data.items[0].options;
    expect(options.some((o: { name: string; priceDelta: number }) => o.name === 'Mal passado' && o.priceDelta === 0)).toBe(true);
    expect(options.some((o: { name: string; priceDelta: number }) => o.name === 'Queijo extra' && o.priceDelta === 300)).toBe(true);
  });

  it('grupo obrigatorio ausente bloqueia o pedido com 422', async () => {
    const res = await http(app)
      .post('/api/public/orders')
      .send({
        slug: slugA,
        customerName: 'Cliente Web',
        items: [{ productId: burgerId, qty: 1, optionIds: [] }],
      })
      .expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('OPTIONS_VALIDATION');
  });

  it('grupo SINGLE nao aceita mais de uma selecao', async () => {
    const res = await http(app)
      .post('/api/public/orders')
      .send({
        slug: slugA,
        customerName: 'Cliente Web',
        items: [{ productId: burgerId, qty: 1, optionIds: [optRare, optMedium] }],
      })
      .expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('OPTIONS_VALIDATION');
  });

  it('grupo MULTIPLE respeita maxSelect', async () => {
    const groups = await http(app).get(`/api/products/${burgerId}/options`).set(auth).expect(200);
    const sauces = groups.body.data.find((g: { id: string }) => g.id === saucesGroupId);
    const threeSauces = sauces.options.slice(0, 3).map((o: { id: string }) => o.id);
    expect(sauces.maxSelect).toBe(2);
    const res = await http(app)
      .post('/api/public/orders')
      .send({
        slug: slugA,
        customerName: 'Cliente Web',
        items: [{ productId: burgerId, qty: 1, optionIds: [optMedium, ...threeSauces] }],
      })
      .expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('OPTIONS_VALIDATION');
  });

  it('opcao de outro produto e rejeitada', async () => {
    const res = await http(app)
      .post('/api/public/orders')
      .send({
        slug: slugA,
        customerName: 'Cliente Web',
        items: [{ productId: comboId, qty: 1, optionIds: [optCheese] }],
      })
      .expect(422);
    expect(res.body.error?.code ?? res.body.code).toBe('OPTION_INVALID');
  });

  it('produto indisponivel nao entra no pedido publico', async () => {
    await http(app).patch(`/api/products/${comboId}`).set(auth).send({ available: false }).expect(200);
    const res = await http(app)
      .post('/api/public/orders')
      .send({ slug: slugA, customerName: 'Cliente Web', items: [{ productId: comboId, qty: 1 }] })
      .expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('PRODUCT_NOT_FOUND');
    await http(app).patch(`/api/products/${comboId}`).set(auth).send({ available: true }).expect(200);
  });

  it('pedido por QR Code cria TABLE com source QR_TABLE e ocupa a mesa', async () => {
    const res = await http(app)
      .post('/api/public/orders')
      .send({
        type: 'QR_TABLE',
        tableToken,
        customerName: 'Cliente Mesa 7',
        items: [{ productId: burgerId, qty: 1, optionIds: [optWellDone, optBacon] }],
      })
      .expect(201);
    expect(res.body.data.type).toBe('TABLE');

    const orderRow = await db.order.findFirstOrThrow({ where: { id: res.body.data.id } });
    expect(orderRow.source).toBe('QR_TABLE');

    const tables = await http(app).get('/api/tables').set(auth).expect(200);
    const tableList = Array.isArray(tables.body.data) ? tables.body.data : tables.body.data.data;
    const row = tableList.find((t: { id: string }) => t.id === res.body.data.tableId);
    expect(row.status).toBe('OCCUPIED');
  });

  it('isDefault em grupo SINGLE fica exclusivo', async () => {
    await http(app)
      .patch(`/api/products/options/${optRare}`)
      .set(auth)
      .send({ isDefault: true })
      .expect(200);
    const groups = await http(app).get(`/api/products/${burgerId}/options`).set(auth).expect(200);
    const doneness = groups.body.data.find((g: { id: string }) => g.id === donenessGroupId);
    const defaults = doneness.options.filter((o: { isDefault: boolean }) => o.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].id).toBe(optRare);
  });

  it('cashier sem products.manage nao gerencia opcoes', async () => {
    await http(app)
      .post(`/api/products/${burgerId}/options/groups`)
      .set(authCashier)
      .send({ name: 'Hackeado' })
      .expect(403);
  });

  it('isolamento multi-tenant nas opcoes', async () => {
    const ownerB = await login(app, fx.ownerB.email);
    await http(app)
      .get(`/api/products/${burgerId}/options`)
      .set({ Authorization: `Bearer ${ownerB.accessToken}` })
      .expect(404);
  });

  it('remover grupo remove opcoes em cascata', async () => {
    const groupId = await createGroup(comboId, { name: 'Temporario', selection: 'SINGLE', required: false });
    const optionId = await createOption(groupId, { name: 'Opcao temp' });
    await http(app).delete(`/api/products/options/groups/${groupId}`).set(auth).expect(200);
    const groups = await http(app).get(`/api/products/${comboId}/options`).set(auth).expect(200);
    expect(groups.body.data.find((g: { id: string }) => g.id === groupId)).toBeUndefined();
    const optionsRes = await db.productOption.findMany({ where: { groupId } });
    expect(optionsRes.map((o) => o.id)).not.toContain(optionId);
  });
});
