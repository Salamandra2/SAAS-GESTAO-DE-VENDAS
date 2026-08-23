import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: join(__dirname, '../../.env') });

const prisma = new PrismaClient();

const DEMO_SLUG = 'demo-burger';

// Catálogo canônico de permissões (fonte: docs/ETAPA-1-ARQUITETURA.md).
// A partir da Fase 3 este catálogo passa a viver em packages/shared.
const PERMISSIONS = [
  'pos.use',
  'orders.create',
  'orders.edit_items',
  'orders.apply_discount',
  'orders.cancel',
  'orders.view',
  'tables.manage',
  'tables.transfer_split',
  'kds.use',
  'cash.open',
  'cash.close',
  'cash.withdrawal',
  'cash.supply',
  'cash.view',
  'products.view',
  'products.manage',
  'inventory.view',
  'inventory.manage',
  'inventory.adjust',
  'purchases.manage',
  'suppliers.manage',
  'customers.view',
  'customers.manage',
  'delivery.manage',
  'delivery.deliver',
  'promotions.manage',
  'finance.view',
  'finance.manage',
  'reports.view',
  'dashboard.view',
  'users.manage',
  'roles.manage',
  'settings.manage',
  'audit.view',
] as const;

const ALL = PERMISSIONS as unknown as string[];

type RoleDef = { name: string; description: string; permissions: string[] };

const ROLES: RoleDef[] = [
  {
    name: 'OWNER',
    description: 'Proprietário - acesso completo',
    permissions: ['*'],
  },
  {
    name: 'ADMIN',
    description: 'Administrador - gestão completa exceto papéis',
    permissions: ALL.filter((p) => p !== 'roles.manage'),
  },
  {
    name: 'MANAGER',
    description: 'Gerente - operação, relatórios e estoque',
    permissions: [
      'pos.use',
      'orders.create',
      'orders.edit_items',
      'orders.apply_discount',
      'orders.cancel',
      'orders.view',
      'tables.manage',
      'tables.transfer_split',
      'kds.use',
      'cash.open',
      'cash.close',
      'cash.supply',
      'cash.view',
      'products.view',
      'products.manage',
      'inventory.view',
      'inventory.manage',
      'inventory.adjust',
      'purchases.manage',
      'suppliers.manage',
      'customers.view',
      'customers.manage',
      'delivery.manage',
      'promotions.manage',
      'finance.view',
      'reports.view',
      'dashboard.view',
    ],
  },
  {
    name: 'CASHIER',
    description: 'Caixa - PDV, pagamentos e caixa',
    permissions: [
      'pos.use',
      'orders.create',
      'orders.edit_items',
      'orders.apply_discount',
      'orders.cancel',
      'orders.view',
      'tables.transfer_split',
      'cash.open',
      'cash.close',
      'cash.supply',
      'cash.view',
      'customers.view',
      'customers.manage',
    ],
  },
  {
    name: 'WAITER',
    description: 'Garçom/Atendente - mesas e pedidos',
    permissions: [
      'pos.use',
      'orders.create',
      'orders.edit_items',
      'orders.view',
      'tables.manage',
      'tables.transfer_split',
    ],
  },
  {
    name: 'KITCHEN',
    description: 'Cozinha - KDS',
    permissions: ['kds.use', 'orders.view'],
  },
  {
    name: 'STOCKIST',
    description: 'Estoquista - estoque, compras e fornecedores',
    permissions: [
      'products.view',
      'inventory.view',
      'inventory.manage',
      'inventory.adjust',
      'purchases.manage',
      'suppliers.manage',
    ],
  },
  {
    name: 'COURIER',
    description: 'Entregador - entregas atribuídas',
    permissions: ['delivery.deliver', 'orders.view'],
  },
];

const USERS: { name: string; email: string; role: string }[] = [
  { name: 'Dono Demo', email: 'owner@demo.local', role: 'OWNER' },
  { name: 'Admin Demo', email: 'admin@demo.local', role: 'ADMIN' },
  { name: 'Gerente Demo', email: 'gerente@demo.local', role: 'MANAGER' },
  { name: 'Caixa Demo', email: 'caixa@demo.local', role: 'CASHIER' },
  { name: 'Garcom Demo', email: 'garcom@demo.local', role: 'WAITER' },
  { name: 'Cozinha Demo', email: 'cozinha@demo.local', role: 'KITCHEN' },
  { name: 'Estoque Demo', email: 'estoque@demo.local', role: 'STOCKIST' },
  { name: 'Entregador Demo', email: 'entregador@demo.local', role: 'COURIER' },
];

function qrToken(): string {
  return randomBytes(6).toString('hex');
}

async function seedTenant() {
  return prisma.tenant.upsert({
    where: { slug: DEMO_SLUG },
    update: {},
    create: {
      slug: DEMO_SLUG,
      name: 'Demo Burger',
      legalName: 'Demo Burger Lda',
      taxId: '5417890123',
      phone: '+244900000000',
      email: 'contacto@demoburger.local',
      address: 'Rua da Demonstracao, 123',
      city: 'Luanda',
      settings: {
        currency: 'AOA',
        locale: 'pt-AO',
        timezone: 'Africa/Luanda',
        publicMenuEnabled: true,
        stock: { strictMode: true },
        cash: { policy: 'PER_OPERATOR' },
        delivery: { freeAbove: null },
        receipt: { footer: 'Obrigado pela preferencia!' },
        theme: { primaryColor: '#f97316' },
      },
      openingHours: [
        { daysOfWeek: [1, 2, 3, 4], open: '11:00', close: '22:00' },
        { daysOfWeek: [5, 6], open: '11:00', close: '23:59' },
        { daysOfWeek: [0], closed: true },
      ],
    },
  });
}

async function seedRolesAndUsers(tenantId: string) {
  const passwordHash = await argon2.hash(process.env.SEED_PASSWORD ?? 'Trocar@123');

  for (const def of ROLES) {
    await prisma.role.upsert({
      where: { tenantId_name: { tenantId, name: def.name } },
      update: { permissions: def.permissions, description: def.description },
      create: { tenantId, name: def.name, description: def.description, permissions: def.permissions },
    });
  }

  const roles = await prisma.role.findMany({ where: { tenantId } });
  const roleByName = new Map(roles.map((r) => [r.name, r.id]));

  for (const u of USERS) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        tenantId,
        roleId: roleByName.get(u.role)!,
        name: u.name,
        email: u.email,
        passwordHash,
      },
    });
  }
}

async function seedPaymentMethods(tenantId: string) {
  const methods = [
    { method: 'CASH' as const, enabled: true, position: 1 },
    { method: 'CARD_CREDIT' as const, enabled: true, position: 2 },
    { method: 'CARD_DEBIT' as const, enabled: true, position: 3 },
    { method: 'PIX' as const, enabled: true, position: 4 },
    { method: 'TRANSFER' as const, enabled: true, position: 5 },
    { method: 'ONLINE' as const, enabled: false, position: 6 },
    { method: 'OTHER' as const, enabled: false, position: 7 },
  ];
  for (const m of methods) {
    await prisma.paymentMethodConfig.upsert({
      where: { tenantId_method: { tenantId, method: m.method } },
      update: { enabled: m.enabled, position: m.position },
      create: { tenantId, ...m },
    });
  }
}

async function seedSequences(tenantId: string) {
  for (const scope of ['order', 'ticket']) {
    await prisma.sequence.upsert({
      where: { tenantId_scope: { tenantId, scope } },
      update: {},
      create: { tenantId, scope },
    });
  }
}

async function seedDeliveryZones(tenantId: string) {
  const zones = [
    { name: 'Centro', fee: 500, minOrderValue: 3000, etaMinutes: 20, position: 1 },
    { name: 'Bairro A', fee: 1000, minOrderValue: 3000, etaMinutes: 30, position: 2 },
    { name: 'Bairro B', fee: 1500, minOrderValue: 5000, etaMinutes: 40, position: 3 },
    { name: 'Bairro C', fee: 2000, minOrderValue: 5000, etaMinutes: 50, position: 4 },
  ];
  for (const z of zones) {
    await prisma.deliveryZone.upsert({
      where: { tenantId_name: { tenantId, name: z.name } },
      update: { fee: z.fee },
      create: { tenantId, ...z },
    });
  }
}

async function seedTables(tenantId: string) {
  const count = await prisma.diningTable.count({ where: { tenantId } });
  if (count > 0) return;
  await prisma.diningTable.createMany({
    data: [1, 2, 3, 4, 5].map((n) => ({
      tenantId,
      name: `Mesa ${String(n).padStart(2, '0')}`,
      seats: 4,
      qrToken: qrToken(),
      position: n,
    })),
  });
}

async function seedFinancialCategories(tenantId: string) {
  const income = ['Vendas', 'Outros recebimentos'];
  const expense = ['Compras', 'Salarios', 'Aluguel', 'Energia', 'Agua', 'Marketing', 'Outros'];
  for (const name of income) {
    await prisma.financialCategory.upsert({
      where: { tenantId_direction_name: { tenantId, direction: 'INCOME', name } },
      update: {},
      create: { tenantId, direction: 'INCOME', name },
    });
  }
  for (const name of expense) {
    await prisma.financialCategory.upsert({
      where: { tenantId_direction_name: { tenantId, direction: 'EXPENSE', name } },
      update: {},
      create: { tenantId, direction: 'EXPENSE', name },
    });
  }
}

async function seedCatalog(tenantId: string) {
  const existing = await prisma.product.count({ where: { tenantId } });
  if (existing > 0) {
    console.log('[seed] Catalogo ja existente - pulando criacao de produtos.');
    return;
  }

  const catBurgers = await prisma.category.create({ data: { tenantId, name: 'Hamburgueres', position: 1 } });
  const catCombos = await prisma.category.create({ data: { tenantId, name: 'Combos', position: 2 } });
  const catSides = await prisma.category.create({ data: { tenantId, name: 'Batatas', position: 3 } });
  const catDrinks = await prisma.category.create({ data: { tenantId, name: 'Bebidas', position: 4 } });
  const catDesserts = await prisma.category.create({ data: { tenantId, name: 'Sobremesas', position: 5 } });
  const catSauces = await prisma.category.create({ data: { tenantId, name: 'Molhos', position: 6 } });

  // Insumos (estoque)
  const supplier = await prisma.supplier.create({
    data: { tenantId, name: 'Distribuidora Central', phone: '+244923000111', notes: '[MOCK] Fornecedor de demonstracao' },
  });

  const ing = async (name: string, sku: string, unit: 'UN' | 'G' | 'ML', current: number, min: number, cost: number) =>
    prisma.inventoryItem.create({
      data: {
        tenantId,
        kind: 'INGREDIENT',
        name,
        sku,
        unit,
        currentQty: current,
        minQty: min,
        unitCost: cost,
        supplierId: supplier.id,
      },
    });

  const bun = await ing('Pao brioche', 'ING-PAO', 'UN', 200, 50, 250);
  const beef = await ing('Carne bovina', 'ING-CARNE', 'G', 10000, 3000, 12);
  const cheese = await ing('Queijo cheddar (fatia)', 'ING-QUEIJO', 'UN', 300, 80, 150);
  const bacon = await ing('Bacon', 'ING-BACON', 'G', 4000, 1000, 18);
  const sauce = await ing('Molho especial', 'ING-MOLHO', 'ML', 5000, 1500, 3);
  const potato = await ing('Batata congelada', 'ING-BATATA', 'G', 15000, 5000, 4);

  // Produtos
  const xBurger = await prisma.product.create({
    data: {
      tenantId,
      categoryId: catBurgers.id,
      type: 'SIMPLE',
      name: 'X-Burger',
      description: 'Pao brioche, carne 150g, cheddar, bacon e molho especial.',
      price: 3500,
      sku: 'XB-001',
      prepTimeMin: 12,
      trackStock: true,
    },
  });

  const cheeseBurger = await prisma.product.create({
    data: {
      tenantId,
      categoryId: catBurgers.id,
      name: 'Cheese Burger',
      description: 'Pao, carne 100g e queijo cheddar.',
      price: 3000,
      sku: 'CB-002',
      prepTimeMin: 10,
    },
  });

  const friesS = await prisma.product.create({
    data: { tenantId, categoryId: catSides.id, name: 'Batata Pequena', price: 1500, sku: 'BT-101', prepTimeMin: 7 },
  });
  const friesL = await prisma.product.create({
    data: { tenantId, categoryId: catSides.id, name: 'Batata Grande', price: 2500, sku: 'BT-102', prepTimeMin: 9 },
  });

  const coke = await prisma.product.create({
    data: { tenantId, categoryId: catDrinks.id, name: 'Coca-Cola Lata', price: 700, sku: 'BV-201' },
  });
  const guarana = await prisma.product.create({
    data: { tenantId, categoryId: catDrinks.id, name: 'Guarana Lata', price: 650, sku: 'BV-202' },
  });
  const water = await prisma.product.create({
    data: { tenantId, categoryId: catDrinks.id, name: 'Agua 500ml', price: 400, sku: 'BV-203' },
  });

  const sundae = await prisma.product.create({
    data: { tenantId, categoryId: catDesserts.id, name: 'Sundae', price: 1200, sku: 'SO-301' },
  });

  const barbecue = await prisma.product.create({
    data: { tenantId, categoryId: catSauces.id, name: 'Molho Barbecue', price: 200, sku: 'MO-401' },
  });

  // Combo Clasico
  const combo = await prisma.product.create({
    data: {
      tenantId,
      categoryId: catCombos.id,
      type: 'COMBO',
      name: 'Combo Classico',
      description: 'Hamburguer + batata + bebida.',
      price: 6500,
      sku: 'CM-501',
      prepTimeMin: 15,
    },
  });

  await prisma.comboGroup.createMany({
    data: [
      { tenantId, comboProductId: combo.id, name: 'Escolha seu hamburguer', minSelect: 1, maxSelect: 1, required: true, position: 1 },
      { tenantId, comboProductId: combo.id, name: 'Escolha sua batata', minSelect: 1, maxSelect: 1, required: true, position: 2 },
      { tenantId, comboProductId: combo.id, name: 'Escolha sua bebida', minSelect: 1, maxSelect: 1, required: true, position: 3 },
    ],
  });
  const comboGroups = await prisma.comboGroup.findMany({ where: { tenantId, comboProductId: combo.id } });
  const groupByName = new Map(comboGroups.map((g) => [g.name, g.id]));

  await prisma.comboGroupItem.createMany({
    data: [
      { tenantId, comboGroupId: groupByName.get('Escolha seu hamburguer')!, productId: xBurger.id, extraPrice: 500 },
      { tenantId, comboGroupId: groupByName.get('Escolha seu hamburguer')!, productId: cheeseBurger.id, extraPrice: 0 },
      { tenantId, comboGroupId: groupByName.get('Escolha sua batata')!, productId: friesS.id, extraPrice: 0 },
      { tenantId, comboGroupId: groupByName.get('Escolha sua batata')!, productId: friesL.id, extraPrice: 800 },
      { tenantId, comboGroupId: groupByName.get('Escolha sua bebida')!, productId: coke.id, extraPrice: 0 },
      { tenantId, comboGroupId: groupByName.get('Escolha sua bebida')!, productId: guarana.id, extraPrice: 0 },
      { tenantId, comboGroupId: groupByName.get('Escolha sua bebida')!, productId: water.id, extraPrice: -200 },
    ],
  });

  // Personalizacao do X-Burger
  const gDoneness = await prisma.optionGroup.create({
    data: { tenantId, productId: xBurger.id, name: 'Ponto da carne', selection: 'SINGLE', required: true, minSelect: 1, maxSelect: 1, position: 1 },
  });
  const gAddons = await prisma.optionGroup.create({
    data: { tenantId, productId: xBurger.id, name: 'Adicionais', selection: 'MULTIPLE', required: false, position: 2 },
  });
  const gSauces = await prisma.optionGroup.create({
    data: { tenantId, productId: xBurger.id, name: 'Molhos', selection: 'MULTIPLE', required: false, maxSelect: 2, position: 3 },
  });
  const gRemove = await prisma.optionGroup.create({
    data: { tenantId, productId: xBurger.id, name: 'Remover ingredientes', selection: 'MULTIPLE', required: false, position: 4 },
  });

  await prisma.productOption.createMany({
    data: [
      { tenantId, groupId: gDoneness.id, name: 'Mal passado', isDefault: false, position: 1 },
      { tenantId, groupId: gDoneness.id, name: 'Ao ponto', isDefault: true, position: 2 },
      { tenantId, groupId: gDoneness.id, name: 'Bem passado', isDefault: false, position: 3 },

      { tenantId, groupId: gAddons.id, name: 'Queijo extra', extraPrice: 300, position: 1 },
      { tenantId, groupId: gAddons.id, name: 'Bacon extra', extraPrice: 400, position: 2 },
      { tenantId, groupId: gAddons.id, name: 'Ovo', extraPrice: 250, position: 3 },
      { tenantId, groupId: gAddons.id, name: 'Carne extra', extraPrice: 1200, position: 4 },
      { tenantId, groupId: gAddons.id, name: 'Cebola caramelizada', extraPrice: 200, position: 5 },

      { tenantId, groupId: gSauces.id, name: 'Ketchup', extraPrice: 100, position: 1 },
      { tenantId, groupId: gSauces.id, name: 'Maionese', extraPrice: 100, position: 2 },
      { tenantId, groupId: gSauces.id, name: 'Barbecue', extraPrice: 150, position: 3 },
      { tenantId, groupId: gSauces.id, name: 'Molho especial', extraPrice: 150, position: 4 },

      { tenantId, groupId: gRemove.id, name: 'Sem cebola', position: 1 },
      { tenantId, groupId: gRemove.id, name: 'Sem tomate', position: 2 },
      { tenantId, groupId: gRemove.id, name: 'Sem queijo', position: 3 },
      { tenantId, groupId: gRemove.id, name: 'Sem bacon', position: 4 },
    ],
  });

  // Ficha tecnica do X-Burger
  await prisma.recipe.create({
    data: {
      tenantId,
      productId: xBurger.id,
      name: 'Receita X-Burger',
      items: {
        create: [
          { tenantId, ingredientId: bun.id, qty: 1 },
          { tenantId, ingredientId: beef.id, qty: 150 },
          { tenantId, ingredientId: cheese.id, qty: 2 },
          { tenantId, ingredientId: bacon.id, qty: 30 },
          { tenantId, ingredientId: sauce.id, qty: 20 },
        ],
      },
    },
  });

  // Ficha tecnica simplificada das batatas
  for (const [product, qty] of [[friesS, 150] as const, [friesL, 250] as const]) {
    await prisma.recipe.create({
      data: {
        tenantId,
        productId: product.id,
        name: `Receita ${product.name}`,
        items: { create: [{ tenantId, ingredientId: potato.id, qty }] },
      },
    });
  }

  void sundae;
  void barbecue;
}

async function seedDemoOrders(tenantId: string) {
  const existing = await prisma.order.count({ where: { tenantId } });
  if (existing > 0) {
    console.log('[seed] Pedidos demo ja existentes - sincronizando sequencia.');
    await syncOrderSequence(tenantId);
    return;
  }

  const owner = await prisma.user.findFirstOrThrow({
    where: { tenantId, email: 'owner@demo.local' },
  });
  const products = await prisma.product.findMany({
    where: { tenantId, active: true },
    select: { id: true, name: true, price: true },
    take: 12,
  });
  if (products.length === 0) {
    console.log('[seed] Sem produtos - pulando pedidos demo.');
    return;
  }

  const maxNumber = await prisma.order.aggregate({
    where: { tenantId },
    _max: { number: true },
  });
  let nextNumber = (maxNumber._max.number ?? 0) + 1;

  let cashSessionId: string | null = null;
  if ((await prisma.cashSession.count({ where: { tenantId, status: 'OPEN' } })) === 0) {
    const session = await prisma.cashSession.create({
      data: {
        tenantId,
        userId: owner.id,
        status: 'OPEN',
        initialAmount: 50000,
        notes: '[MOCK] Sessao aberta pelo seed',
      },
    });
    cashSessionId = session.id;
  }

  const TYPES = ['COUNTER', 'TAKEAWAY', 'DELIVERY', 'TABLE', 'TICKET'] as const;
  let random = 42;
  const rand = () => {
    random = (random * 1103515245 + 12345) % 2147483648;
    return random / 2147483648;
  };

  let created = 0;
  for (let day = 6; day >= 0; day--) {
    const ordersPerDay = day === 0 ? 9 : 4 + Math.floor(rand() * 3);
    for (let i = 0; i < ordersPerDay; i++) {
      const createdAt = new Date();
      createdAt.setDate(createdAt.getDate() - day);
      createdAt.setHours(10 + Math.floor(rand() * 11), Math.floor(rand() * 60), 0, 0);
      if (createdAt > new Date()) continue;

      const itemCount = 1 + Math.floor(rand() * 3);
      const chosen = [...products].sort(() => rand() - 0.5).slice(0, itemCount);
      const items = chosen.map((product) => {
        const qty = 1 + Math.floor(rand() * 2);
        const total = Number(product.price) * qty;
        return { productId: product.id, nameSnapshot: product.name, unitPrice: product.price, qty, total };
      });
      const orderTotal = items.reduce((sum, item) => sum + item.total, 0);

      await prisma.order.create({
        data: {
          tenantId,
          number: nextNumber++,
          type: TYPES[Math.floor(rand() * TYPES.length)],
          source: 'PDV',
          status: day === 0 && i === ordersPerDay - 1 ? 'READY' : 'COMPLETED',
          createdById: owner.id,
          cashSessionId: day === 0 ? cashSessionId : null,
          subtotal: orderTotal,
          total: orderTotal,
          createdAt,
          updatedAt: createdAt,
          completedAt: createdAt,
          items: { create: items.map((item) => ({ tenantId, ...item })) },
        },
      });
      created++;
    }
  }

  console.log(`[seed] ${created} pedidos demo criados (ultimos 7 dias)`);

  // Sincroniza a sequencia de pedidos com o maior numero ja usado,
  // evitando colisao na primeira venda real criada via API.
  await prisma.sequence.upsert({
    where: { tenantId_scope: { tenantId, scope: 'order' } },
    update: { value: nextNumber - 1 },
    create: { tenantId, scope: 'order', value: nextNumber - 1 },
  });
}

async function syncOrderSequence(tenantId: string): Promise<void> {
  const maxNumber = await prisma.order.aggregate({
    where: { tenantId },
    _max: { number: true },
  });
  const value = maxNumber._max.number ?? 0;
  await prisma.sequence.upsert({
    where: { tenantId_scope: { tenantId, scope: 'order' } },
    update: { value },
    create: { tenantId, scope: 'order', value },
  });
}

async function main() {
  console.log('[seed] Iniciando seed de desenvolvimento (DADOS MOCKADOS)...\n');

  const tenant = await seedTenant();
  console.log(`[seed] Tenant demo: ${tenant.name} (${tenant.slug})`);

  await seedRolesAndUsers(tenant.id);
  console.log(`[seed] ${ROLES.length} papeis + ${USERS.length} usuarios`);

  await seedPaymentMethods(tenant.id);
  console.log('[seed] Metodos de pagamento configurados');

  await seedSequences(tenant.id);
  await seedDeliveryZones(tenant.id);
  await seedTables(tenant.id);
  await seedFinancialCategories(tenant.id);
  console.log('[seed] Sequencias, zonas de entrega, mesas e categorias financeiras');

  await seedCatalog(tenant.id);
  await seedDemoOrders(tenant.id);

  const counts = {
    tenants: await prisma.tenant.count(),
    users: await prisma.user.count(),
    roles: await prisma.role.count(),
    categories: await prisma.category.count(),
    products: await prisma.product.count(),
    optionGroups: await prisma.optionGroup.count(),
    productOptions: await prisma.productOption.count(),
    combos: await prisma.comboGroupItem.count(),
    recipes: await prisma.recipe.count(),
    inventoryItems: await prisma.inventoryItem.count(),
    deliveryZones: await prisma.deliveryZone.count(),
    tables: await prisma.diningTable.count(),
  };
  console.log('\n[seed] Resumo:', counts);

  const pwd = process.env.SEED_PASSWORD ?? 'Trocar@123';
  console.log(`
============================================================
 ATENCAO: credenciais APENAS para desenvolvimento.
 Nunca utilize esta senha em producao.
 Login: owner@demo.local / admin@demo.local / caixa@...
 Senha: ${pwd}
 Tenant: http://localhost:3000/menu/${tenant.slug}
============================================================`);
}

main()
  .catch((e) => {
    console.error('[seed] Falhou:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
