import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export interface RequestContext {
  requestId: string;
  tenantId?: string;
  userId?: string;
  sessionId?: string;
  ip?: string;
  userAgent?: string;
}const asyncLocalStorage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(store: RequestContext, callback: () => T): T {
  return asyncLocalStorage.run(store, callback);
}

export function getRequestContext(): RequestContext | undefined {
  return asyncLocalStorage.getStore();
}

export function newRequestContext(ip?: string, userAgent?: string): RequestContext {
  return { requestId: randomUUID(), ip, userAgent };
}
