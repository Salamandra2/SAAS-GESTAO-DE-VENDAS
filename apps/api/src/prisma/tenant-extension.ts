import { PrismaClient } from '@prisma/client';
import { getRequestContext } from '../common/context/request-context';

const TENANT_MODELS = new Set([
  'User',
  'Session',
  'AuditLog',
  'Category',
  'Product',
  'OptionGroup',
  'ProductOption',
  'ComboGroup',
  'ComboGroupItem',
  'Recipe',
  'RecipeItem',
  'InventoryItem',
  'InventoryMovement',
  'Supplier',
  'PurchaseOrder',
  'PurchaseOrderItem',
  'Customer',
  'CustomerAddress',
  'DeliveryZone',
  'DiningTable',
  'Order',
  'OrderItem',
  'OrderItemOption',
  'OrderStatusHistory',
  'Payment',
  'CashSession',
  'CashMovement',
  'Promotion',
  'Coupon',
  'CouponRedemption',
  'FinancialCategory',
  'FinancialTransaction',
  'Notification',
  'Sequence',
  'PaymentMethodConfig',
]);

const READ_OPS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
]);
const FILTERED_WRITE_OPS = new Set(['update', 'updateMany', 'delete', 'deleteMany']);

/* eslint-disable @typescript-eslint/no-explicit-any */
function andTenantFilter(tenantId: string, existingWhere: any): any {
  const conditions = [{ tenantId }];
  if (existingWhere !== undefined && existingWhere !== null) conditions.push(existingWhere);
  return { AND: conditions };
}

function stripTenantFromData(data: any): void {
  if (data && typeof data === 'object' && !Array.isArray(data)) delete data.tenantId;
}

export function createTenantAwareClient(): PrismaClient {
  const base = new PrismaClient({
    // No Jest, erros tratados (ex.: P2002 esperado) poluem o pós-teste e derrubam a run.
    log: process.env.JEST_WORKER_ID ? [] : ['warn', 'error'],
  });

  const extended = base.$extends({
    name: 'tenantScope',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const ctx = getRequestContext();
          if (!model || !ctx?.tenantId || !TENANT_MODELS.has(model)) {
            return query(args);
          }

          const a = (args ?? {}) as Record<string, any>;

          if (READ_OPS.has(operation)) {
            a.where = andTenantFilter(ctx.tenantId, a.where);
            return query(a);
          }

          if (FILTERED_WRITE_OPS.has(operation)) {
            // update/delete usam WhereUniqueInput: o campo único precisa ficar
            // no nível superior do where, então mesclamos tenantId em vez de usar AND.
            a.where = { ...(a.where ?? {}), tenantId: ctx.tenantId };
            stripTenantFromData(a.data);
            return query(a);
          }

          if (operation === 'create') {
            a.data = { ...(a.data ?? {}), tenantId: ctx.tenantId };
            return query(a);
          }

          if (operation === 'createMany' || operation === 'createManyAndReturn') {
            if (Array.isArray(a.data)) a.data = a.data.map((d: any) => ({ ...d, tenantId: ctx.tenantId }));
            else a.data = { ...(a.data ?? {}), tenantId: ctx.tenantId };
            return query(a);
          }

          if (operation === 'upsert') {
            throw new Error('PRISMA_TENANT_UPSERT_FORBIDDEN');
          }

          return query(a);
        },
      },
    },
  });

  return extended as unknown as PrismaClient;
}

export type TenantAwarePrismaClient = ReturnType<typeof createTenantAwareClient>;
