import argon2 from 'argon2';
import { createTenantAwareClient } from '../../src/prisma/tenant-extension';

const PASSWORD = 'Password123!';

export interface TestFixtures {
  tenantAId: string;
  tenantBId: string;
  ownerA: { id: string; email: string };
  cashierA: { id: string; email: string };
  ownerB: { id: string; email: string };
}

export async function seedFixtures(): Promise<TestFixtures> {
  const db = createTenantAwareClient();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
  const passwordHash = await argon2.hash(PASSWORD);

  const tenantA = await db.tenant.create({
    data: { slug: `tenant-a-${suffix}`, name: 'Tenant A', settings: {}, openingHours: {} },
  });
  const tenantB = await db.tenant.create({
    data: { slug: `tenant-b-${suffix}`, name: 'Tenant B', settings: {}, openingHours: {} },
  });

  const roleOwnerA = await db.role.create({
    data: { tenantId: tenantA.id, name: 'OWNER', permissions: ['*'] },
  });
  const roleCashierA = await db.role.create({
    data: {
      tenantId: tenantA.id,
      name: 'CASHIER',
      permissions: ['pos.use', 'orders.view', 'customers.view'],
    },
  });
  const roleOwnerB = await db.role.create({
    data: { tenantId: tenantB.id, name: 'OWNER', permissions: ['*'] },
  });

  const ownerA = await db.user.create({
    data: {
      tenantId: tenantA.id,
      roleId: roleOwnerA.id,
      name: 'Owner A',
      email: `owner-a-${suffix}@test.local`,
      passwordHash,
    },
  });
  const cashierA = await db.user.create({
    data: {
      tenantId: tenantA.id,
      roleId: roleCashierA.id,
      name: 'Cashier A',
      email: `cashier-a-${suffix}@test.local`,
      passwordHash,
    },
  });
  const ownerB = await db.user.create({
    data: {
      tenantId: tenantB.id,
      roleId: roleOwnerB.id,
      name: 'Owner B',
      email: `owner-b-${suffix}@test.local`,
      passwordHash,
    },
  });

  return {
    tenantAId: tenantA.id,
    tenantBId: tenantB.id,
    ownerA: { id: ownerA.id, email: ownerA.email },
    cashierA: { id: cashierA.id, email: cashierA.email },
    ownerB: { id: ownerB.id, email: ownerB.email },
  };
}

export async function cleanupFixtures(fixtures: TestFixtures): Promise<void> {
  const db = createTenantAwareClient();
  await db.tenant.deleteMany({ where: { id: { in: [fixtures.tenantAId, fixtures.tenantBId] } } });
  await db.$disconnect();
}
