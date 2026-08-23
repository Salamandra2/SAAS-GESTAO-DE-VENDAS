'use client';

import { useMemo, useState } from 'react';
import { Minus, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';
import type { CartItem, CreatedOrder, OrderPaymentInput, PosProduct } from '@/lib/api-pos';
import { formatKz } from '@/lib/format';
import { cartSubtotal, useCreateOrder, usePosProducts } from '@/hooks/use-pos';
import { useOpenCashSession } from '@/hooks/use-cash';
import { useTables } from '@/hooks/use-tables';

const DESTINATIONS = [
  { value: 'COUNTER', label: 'Balcão' },
  { value: 'TABLE', label: 'Mesa' },
  { value: 'TICKET', label: 'Comanda' },
] as const;

type Destination = (typeof DESTINATIONS)[number]['value'];

const PAYMENT_METHODS: { value: OrderPaymentInput['method']; label: string }[] = [
  { value: 'CASH', label: 'Dinheiro' },
  { value: 'CARD_CREDIT', label: 'Cartão de crédito' },
  { value: 'CARD_DEBIT', label: 'Cartão de débito' },
  { value: 'PIX', label: 'Transferência' },
  { value: 'TRANSFER', label: 'TPA' },
];

export default function PdvPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const can = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [method, setMethod] = useState<OrderPaymentInput['method']>('CASH');
  const [received, setReceived] = useState('');
  const [lastOrder, setLastOrder] = useState<CreatedOrder | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showCashOpen, setShowCashOpen] = useState(false);
  const [initialAmount, setInitialAmount] = useState('0');
  const [destination, setDestination] = useState<Destination>('COUNTER');
  const [selectedTableId, setSelectedTableId] = useState('');

  const productsQuery = usePosProducts(search.trim());
  const tablesQuery = useTables();
  const freeTables = (tablesQuery.data ?? []).filter((table) => table.status === 'FREE');
  const createOrderMutation = useCreateOrder({
    onSuccess: (order) => {
      setLastOrder(order);
      setCart([]);
      setDiscount('');
      setDiscountReason('');
      setReceived('');
      setShowCashOpen(false);
      setSelectedTableId('');
    },
  });
  const openCash = useOpenCashSession();

  const subtotal = useMemo(() => cartSubtotal(cart), [cart]);
  const discountValue = Math.min(Number(discount) || 0, subtotal);
  const total = Math.max(0, Math.round((subtotal - discountValue) * 100) / 100);
  const receivedValue = Number(received) || 0;
  const change = method === 'CASH' ? receivedValue - total : 0;

  function addToCart(product: PosProduct) {
    setLastOrder(null);
    setErrorMessage(null);
    setCart((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) {
        return current.map((item) =>
          item.productId === product.id ? { ...item, qty: item.qty + 1 } : item,
        );
      }
      return [
        ...current,
        {
          productId: product.id,
          name: product.name,
          unitPrice: product.promoPrice ?? product.price,
          qty: 1,
        },
      ];
    });
  }

  function changeQty(productId: string, delta: number) {
    setCart((current) =>
      current
        .map((item) =>
          item.productId === productId ? { ...item, qty: item.qty + delta } : item,
        )
        .filter((item) => item.qty > 0),
    );
  }

  async function handleCheckout() {
    setErrorMessage(null);
    if (cart.length === 0) return;
    if (destination === 'TABLE' && !selectedTableId) {
      setErrorMessage('Selecione a mesa para o pedido.');
      return;
    }
    if (method === 'CASH' && receivedValue < total) {
      setErrorMessage('Valor recebido em dinheiro é menor que o total.');
      return;
    }
    try {
      await createOrderMutation.mutateAsync({
        items: cart,
        discountAmount: discountValue > 0 ? discountValue : undefined,
        discountReason: discountValue > 0 ? discountReason || 'Desconto' : undefined,
        payments: [
          {
            method,
            amount: total,
            ...(method === 'CASH' && receivedValue > total
              ? { receivedAmount: receivedValue }
              : {}),
          },
        ],
        type: destination,
        tableId: destination === 'TABLE' ? selectedTableId : undefined,
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CASH_SESSION_REQUIRED') {
        setShowCashOpen(true);
        setErrorMessage('Abra o caixa para receber pagamentos em dinheiro.');
      } else {
        setErrorMessage(error instanceof Error ? error.message : 'Erro ao finalizar venda.');
      }
    }
  }

  async function handleOpenCash() {
    try {
      await openCash.mutateAsync(Number(initialAmount) || 0);
      setShowCashOpen(false);
      setErrorMessage(null);
    } catch {
      setErrorMessage('Não foi possível abrir o caixa.');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar produtos..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>

        {productsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">A carregar produtos...</p>
        ) : productsQuery.isError ? (
          <p className="text-sm text-destructive">Erro ao carregar produtos.</p>
        ) : productsQuery.data && productsQuery.data.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {productsQuery.data.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => addToCart(product)}
                className="flex flex-col justify-between rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary hover:bg-accent"
              >
                <span className="text-sm font-medium leading-tight">{product.name}</span>
                <span className="mt-2 text-base font-semibold">
                  {formatKz(product.promoPrice ?? product.price)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum produto encontrado.</p>
        )}
      </section>

      <aside className="space-y-4">
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5" />
              <h2 className="font-semibold">Pedido atual</h2>
            </div>

            <div className="space-y-2">
              <Label>Destino</Label>
              <div className="grid grid-cols-3 gap-2">
                {DESTINATIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setDestination(option.value);
                      if (option.value !== 'TABLE') setSelectedTableId('');
                    }}
                    className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                      destination === option.value
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-card hover:bg-accent'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {destination === 'TABLE' && (
                <select
                  value={selectedTableId}
                  onChange={(event) => setSelectedTableId(event.target.value)}
                  className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                  aria-label="Selecionar mesa"
                >
                  <option value="">Selecionar mesa livre...</option>
                  {freeTables.map((table) => (
                    <option key={table.id} value={table.id}>
                      {table.name} ({table.seats} lugares)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Toque num produto para adicionar.
              </p>
            ) : (
              <ul className="space-y-2">
                {cart.map((item) => (
                  <li key={item.productId} className="flex items-center gap-2 rounded-md border p-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatKz(item.unitPrice)} × {item.qty}
                      </p>
                    </div>
                    <Button size="icon" variant="outline" onClick={() => changeQty(item.productId, -1)}>
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-6 text-center text-sm font-semibold">{item.qty}</span>
                    <Button size="icon" variant="outline" onClick={() => changeQty(item.productId, 1)}>
                      <Plus className="h-3 w-3" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {can('orders.apply_discount') && cart.length > 0 && (
              <div className="grid grid-cols-[1fr_1.4fr] gap-2">
                <div className="space-y-1">
                  <Label htmlFor="discount">Desconto</Label>
                  <Input
                    id="discount"
                    type="number"
                    min={0}
                    step={100}
                    placeholder="0"
                    value={discount}
                    onChange={(event) => setDiscount(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="discount-reason">Motivo</Label>
                  <Input
                    id="discount-reason"
                    placeholder="Ex.: cortesia"
                    value={discountReason}
                    onChange={(event) => setDiscountReason(event.target.value)}
                  />
                </div>
              </div>
            )}

            <dl className="space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{formatKz(subtotal)}</dd>
              </div>
              {discountValue > 0 && (
                <div className="flex justify-between text-destructive">
                  <dt>Desconto</dt>
                  <dd>-{formatKz(discountValue)}</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-bold">
                <dt>Total</dt>
                <dd>{formatKz(total)}</dd>
              </div>
            </dl>

            <div className="space-y-2">
              <Label>Método de pagamento</Label>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setMethod(option.value)}
                    className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                      method === option.value
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-card hover:bg-accent'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {method === 'CASH' && (
              <div className="space-y-1">
                <Label htmlFor="received">Valor recebido</Label>
                <Input
                  id="received"
                  type="number"
                  min={0}
                  step={100}
                  value={received}
                  onChange={(event) => setReceived(event.target.value)}
                  placeholder={String(total)}
                />
                {receivedValue >= total && received !== '' && (
                  <p className="text-sm font-medium text-green-600 dark:text-green-400">
                    Troco: {formatKz(change)}
                  </p>
                )}
              </div>
            )}

            {errorMessage && <p className="text-sm text-destructive">{errorMessage}</p>}

            {showCashOpen && (
              <div className="space-y-2 rounded-md border border-dashed p-3">
                <Label htmlFor="initial-amount">Valor de abertura do caixa</Label>
                <div className="flex gap-2">
                  <Input
                    id="initial-amount"
                    type="number"
                    min={0}
                    step={100}
                    value={initialAmount}
                    onChange={(event) => setInitialAmount(event.target.value)}
                  />
                  <Button onClick={handleOpenCash} disabled={openCash.isPending}>
                    Abrir
                  </Button>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={cart.length === 0 || createOrderMutation.isPending}
                onClick={handleCheckout}
              >
                {createOrderMutation.isPending ? 'A processar...' : 'Finalizar venda'}
              </Button>
              {cart.length > 0 && (
                <Button variant="outline" size="icon" onClick={() => setCart([])} aria-label="Limpar">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            {lastOrder && (
              <div className="rounded-md border bg-muted/40 p-3 text-sm">
                <p className="font-semibold">Venda #{lastOrder.number} concluída</p>
                <p className="text-muted-foreground">Total: {formatKz(lastOrder.total)}</p>
                {lastOrder.changeDue != null && lastOrder.changeDue > 0 && (
                  <p className="font-medium text-green-600 dark:text-green-400">
                    Troco: {formatKz(lastOrder.changeDue)}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
