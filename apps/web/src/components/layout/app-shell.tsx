'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Armchair,
  BarChart3,
  Boxes,
  ClipboardList,
  Landmark,
  LayoutDashboard,
  LogOut,
  MonitorPlay,
  Percent,
  Settings,
  ShoppingCart,
  Store,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { logoutRequest } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, permission: null },
  { href: '/pdv', label: 'PDV', icon: ShoppingCart, permission: 'pos.use' },
  { href: '/caixa', label: 'Caixa', icon: Wallet, permission: 'cash.view' },
  { href: '/pedidos', label: 'Pedidos', icon: ClipboardList, permission: 'orders.view' },
  { href: '/mesas', label: 'Mesas', icon: Armchair, permission: 'tables.manage' },
  { href: '/kds', label: 'Cozinha (KDS)', icon: MonitorPlay, permission: 'kds.use' },
  { href: '/produtos', label: 'Produtos', icon: UtensilsCrossed, permission: 'products.view' },
  { href: '/clientes', label: 'Clientes', icon: Users, permission: 'customers.view' },
  { href: '/estoque', label: 'Estoque', icon: Boxes, permission: 'inventory.view' },
  { href: '/promocoes', label: 'Promoções', icon: Percent, permission: 'promotions.manage' },
  { href: '/financeiro', label: 'Financeiro', icon: Landmark, permission: 'finance.view' },
  { href: '/relatorios', label: 'Relatórios', icon: BarChart3, permission: 'reports.view' },
  { href: '/configuracoes', label: 'Configurações', icon: Settings, permission: 'settings.manage' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const permissions = user?.role.permissions ?? [];
  const can = (permission: string | null) =>
    !permission || permissions.includes('*') || permissions.includes(permission);

  async function handleLogout() {
    await logoutRequest();
    router.replace('/login');
  }

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 flex-col border-r bg-card md:flex">
        <div className="flex h-14 items-center gap-2 border-b px-4">
          <Store className="h-5 w-5" />
          <span className="font-semibold">Gestão de Vendas</span>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.filter((item) => can(item.permission)).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b px-4">
          <div className="text-sm text-muted-foreground">{user ? user.name : ''}</div>
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            Sair
          </Button>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
