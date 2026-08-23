import { useAuthStore, type SessionUser } from './auth-store';

const BASE = '/api';

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

let refreshPromise: Promise<boolean> | null = null;

export async function tryRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${BASE}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) return false;
        const json = await res.json();
        useAuthStore.getState().setToken(json.data.accessToken);
        return true;
      } catch {
        return false;
      } finally {
        queueMicrotask(() => {
          refreshPromise = null;
        });
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(path: string, options: RequestInit, retry: boolean): Promise<T> {
  const { accessToken } = useAuthStore.getState();

  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...((options.headers as Record<string, string>) ?? {}),
  };

  const res = await fetch(`${BASE}${path}`, { ...options, headers, credentials: 'include' });

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const refreshed = await tryRefresh();
    if (refreshed) return request<T>(path, options, false);
    useAuthStore.getState().clear();
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {}

  const body = json as
    | { success?: boolean; data?: T; error?: { code?: string; message?: string; details?: unknown } }
    | null;

  if (!res.ok || body?.success === false) {
    throw new ApiError(
      body?.error?.message ?? 'Erro inesperado. Tente novamente.',
      body?.error?.code ?? 'UNKNOWN',
      res.status,
      body?.error?.details,
    );
  }

  return body!.data as T;
}

export function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options, true);
}

export async function loginRequest(email: string, password: string): Promise<{ accessToken: string; user: SessionUser }> {
  const result = await request<{ accessToken: string; user: SessionUser }>(
    '/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    false,
  );
  useAuthStore.getState().setToken(result.accessToken);
  useAuthStore.getState().setUser(result.user);
  return result;
}

export async function logoutRequest(): Promise<void> {
  try {
    await request('/auth/logout', { method: 'POST' }, false);
  } finally {
    useAuthStore.getState().clear();
  }
}

export async function fetchSession(): Promise<SessionUser> {
  const me = await api<{
    id: string;
    name: string;
    email: string;
    role: { id: string; name: string; permissions: string[] };
    tenant: { id: string };
  }>('/auth/me');
  const user: SessionUser = {
    id: me.id,
    name: me.name,
    email: me.email,
    role: me.role,
    tenantId: me.tenant.id,
  };
  useAuthStore.getState().setUser(user);
  return user;
}
