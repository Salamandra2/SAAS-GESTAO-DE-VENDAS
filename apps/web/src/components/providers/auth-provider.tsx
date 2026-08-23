'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { fetchSession, tryRefresh } from '@/lib/api-client';
import { useAuthStore, type SessionUser } from '@/lib/auth-store';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: AuthStatus;
  user: SessionUser | null;
}

const AuthContext = createContext<AuthContextValue>({ status: 'loading', user: null });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      if (accessToken) {
        try {
          await fetchSession();
          if (!cancelled) setStatus('authenticated');
          return;
        } catch {}
      }
      const refreshed = await tryRefresh();
      if (refreshed) {
        try {
          await fetchSession();
          if (!cancelled) {
            setStatus('authenticated');
            return;
          }
        } catch {}
      }
      if (!cancelled) setStatus('anonymous');
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  return <AuthContext.Provider value={{ status, user }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
