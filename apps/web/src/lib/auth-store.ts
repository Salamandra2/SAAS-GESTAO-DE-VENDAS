import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: { id: string; name: string; permissions: string[] };
  tenantId?: string;
}

interface AuthState {
  accessToken: string | null;
  user: SessionUser | null;
  setToken: (token: string) => void;
  setUser: (user: SessionUser | null) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      setToken: (token) => set({ accessToken: token }),
      setUser: (user) => set({ user }),
      clear: () => set({ accessToken: null, user: null }),
    }),
    {
      name: 'saas-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ user: state.user }),
    },
  ),
);

export function hasPermission(user: SessionUser | null, permission: string): boolean {
  if (!user) return false;
  return user.role.permissions.includes('*') || user.role.permissions.includes(permission);
}
