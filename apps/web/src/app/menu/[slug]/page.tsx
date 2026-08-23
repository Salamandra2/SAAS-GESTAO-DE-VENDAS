'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { CheckCircle2, Loader2, Minus, Plus, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  fetchPublicMenu,
  PublicApiError,
  submitPublicOrder,
  type PublicMenu,
  type PublicMenuProduct,
} from '@/lib/api-public';
import { formatKz } from '@/lib/format';

interface CartLine {
  key: string;
  productId: string;
  productName: string;
  qty: number;
  unitPrice: number;
  optionIds: string[];
  optionLabels: string[];
}

export default function PublicMenuPage() {
  const params = useParams<{ slug: string }>();
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <MenuContent slug={params.slug} />
    </Suspense>
  );
}

function MenuContent({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const tableToken = searchParams.get('mesa') ?? undefined;

  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customizing, setCustomizing] = useState<PublicMenuProduct | null>(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [orderResult, setOrderResult] = useState<{ number: number; total: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPublicMenu(slug, tableToken)
      .then((data) => {
        if (!cancelled) setMenu(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof PublicApiError ? err.message : 'Não foi possível carregar o cardápio.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug, tableToken]);

  const total = useMemo(
    () => cart.reduce((sum, line) => sum + line.unitPrice * line.qty, 0),
    [cart],
  );

  const addToCart = useCallback((line: CartLine) => {
    setCart((current) => [...current, line]);
    setCustomizing(null);
  }, []);

  if (loadError) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-lg font-semibold">Cardápio indisponível</p>
        <p className="text-sm text-muted-foreground">{loadError}</p>
      </main>
    );
  }

  if (!menu) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (orderResult) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <CheckCircle2 className="h-12 w-12 text-green-600" />
        <h1 className="text-xl font-bold">Pedido enviado!</h1>
        <p className="text-sm text-muted-foreground">
          Pedido <strong>#{orderResult.number}</strong> · Total {formatKz(orderResult.total)}
        </p>
        {menu.table && (
          <p className="text-sm text-muted-foreground">Aguarde o atendimento na {menu.table.name}.</p>
        )}
        <Button variant="outline" onClick={() => window.location.reload()}>
          Fazer novo pedido
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-6 p-4 pb-32">
      <header className="space-y-1 border-b pb-4 pt-4">
        <h1 className="text-2xl font-bold">{menu.tenant.name}</h1>
        {menu.table && (
          <p className="text-sm font-medium text-orange-600 dark:text-orange-400">{menu.table.name}</p>
        )}
        <p className="text-sm text-muted-foreground">
          Peça pelo celular · retire no balcão{menu.table ? ' ou peça à mesa' : ''}
        </p>
      </header>

      {menu.categories.map((category) => (
        <section key={category.id} className="space-y-3">
          <h2 className="text-lg font-semibold">{category.name}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {category.products.map((product) => (
              <Card key={product.id}>
                <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
                  <div>
                    <p className="font-medium">{product.name}</p>
                    {product.description && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {product.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <span className="font-semibold">
                      {formatKz(product.promoPrice ?? product.price)}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setCustomizing(product)}>
                      <Plus className="mr-1 h-4 w-4" /> Adicionar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ))}

      {cart.length > 0 && !showCheckout && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background p-3 shadow-lg">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              <ShoppingBag className="mr-1 inline h-4 w-4" />
              {cart.reduce((sum, line) => sum + line.qty, 0)} itens ·{' '}
              <strong className="text-foreground">{formatKz(total)}</strong>
            </div>
            <Button onClick={() => setShowCheckout(true)}>Ver pedido</Button>
          </div>
        </div>
      )}

      {cart.length > 0 && showCheckout && (
        <CheckoutPanel
          cart={cart}
          total={total}
          tableName={menu.table?.name ?? null}
          pending={false}
          onBack={() => setShowCheckout(false)}
          onChangeQty={(key, delta) =>
            setCart((current) =>
              current
                .map((line) => (line.key === key ? { ...line, qty: line.qty + delta } : line))
                .filter((line) => line.qty > 0),
            )
          }
          onSubmit={async (name, phone, notes) => {
            const result = await submitPublicOrder({
              ...(menu.table ? { type: 'QR_TABLE', tableToken } : { type: 'TAKEAWAY', slug }),
              customerName: name,
              ...(phone ? { customerPhone: phone } : {}),
              ...(notes ? { notes } : {}),
              items: cart.map((line) => ({
                productId: line.productId,
                qty: line.qty,
                optionIds: line.optionIds,
              })),
            });
            setOrderResult(result);
          }}
        />
      )}

      {customizing && (
        <CustomizeModal product={customizing} onClose={() => setCustomizing(null)} onSave={addToCart} />
      )}
    </main>
  );
}

function CustomizeModal(props: {
  product: PublicMenuProduct;
  onClose: () => void;
  onSave: (line: CartLine) => void;
}) {
  const defaults = useMemo(() => {
    const selected: Record<string, string[]> = {};
    for (const group of props.product.optionGroups) {
      selected[group.id] = group.options.filter((option) => option.isDefault).map((option) => option.id);
    }
    return selected;
  }, [props.product]);

  const [selections, setSelections] = useState<Record<string, string[]>>(defaults);

  function toggle(groupId: string, optionId: string, mode: 'SINGLE' | 'MULTIPLE') {
    setSelections((current) => {
      const currentList = current[groupId] ?? [];
      if (mode === 'SINGLE') {
        return { ...current, [groupId]: [optionId] };
      }
      return {
        ...current,
        [groupId]: currentList.includes(optionId)
          ? currentList.filter((id) => id !== optionId)
          : [...currentList, optionId],
      };
    });
  }

  const chosenOptions = props.product.optionGroups.flatMap((group) =>
    (selections[group.id] ?? [])
      .map((optionId) => group.options.find((option) => option.id === optionId))
      .filter((option): option is NonNullable<typeof option> => !!option),
  );

  const missingRequired = props.product.optionGroups.filter(
    (group) => group.required && (selections[group.id] ?? []).length === 0,
  );

  const base = props.product.promoPrice ?? props.product.price;
  const extras = chosenOptions.reduce((sum, option) => sum + option.extraPrice, 0);

  function handleAdd() {
    props.onSave({
      key: `${props.product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      productId: props.product.id,
      productName: props.product.name,
      qty: 1,
      unitPrice: Math.round((base + extras) * 100) / 100,
      optionIds: chosenOptions.map((option) => option.id),
      optionLabels: chosenOptions.map((option) => option.name),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" role="dialog">
      <Card className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-b-none sm:rounded-b-lg">
        <CardContent className="space-y-4 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-lg font-bold">{props.product.name}</p>
              {props.product.description && (
                <p className="text-sm text-muted-foreground">{props.product.description}</p>
              )}
            </div>
            <Button size="sm" variant="ghost" onClick={props.onClose}>
              ✕
            </Button>
          </div>

          {props.product.optionGroups.map((group) => (
            <fieldset key={group.id} className="space-y-1">
              <legend className="pb-1 text-sm font-medium">
                {group.name}
                {group.required && <span className="ml-1 text-destructive">*</span>}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {group.selection === 'SINGLE' ? 'escolha 1' : 'escolha várias'}
                  {group.maxSelect !== null ? ` (máx. ${group.maxSelect})` : ''}
                </span>
              </legend>
              {group.options.map((option) => {
                const active = (selections[group.id] ?? []).includes(option.id);
                return (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer items-center justify-between rounded-md border px-3 py-2 text-sm transition-colors ${
                      active ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30' : 'hover:bg-accent/50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type={group.selection === 'SINGLE' ? 'radio' : 'checkbox'}
                        checked={active}
                        onChange={() => toggle(group.id, option.id, group.selection)}
                        name={`group-${group.id}`}
                        className="accent-orange-600"
                      />
                      {option.name}
                    </span>
                    {option.extraPrice > 0 && (
                      <span className="tabular-nums text-muted-foreground">+{formatKz(option.extraPrice)}</span>
                    )}
                  </label>
                );
              })}
            </fieldset>
          ))}

          {missingRequired.length > 0 && (
            <p className="text-sm text-destructive">
              Escolha uma opção em: {missingRequired.map((group) => group.name).join(', ')}
            </p>
          )}

          <Button className="w-full" disabled={missingRequired.length > 0} onClick={handleAdd}>
            Adicionar · {formatKz(Math.round((base + extras) * 100) / 100)}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function CheckoutPanel(props: {
  cart: CartLine[];
  total: number;
  tableName: string | null;
  pending: boolean;
  onBack: () => void;
  onChangeQty: (key: string, delta: number) => void;
  onSubmit: (name: string, phone: string, notes: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function handleSubmit() {
    setError(null);
    setSending(true);
    try {
      await props.onSubmit(name.trim(), phone.trim(), notes.trim());
    } catch {
      setError('Não foi possível enviar o pedido. Tente novamente.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" role="dialog">
      <Card className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-b-none sm:rounded-b-lg">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <p className="text-lg font-bold">Seu pedido{props.tableName ? ` · ${props.tableName}` : ''}</p>
            <Button size="sm" variant="ghost" onClick={props.onBack}>
              ✕
            </Button>
          </div>

          <ul className="divide-y rounded-md border">
            {props.cart.map((line) => (
              <li key={line.key} className="space-y-1 px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex-1 font-medium">{line.productName}</span>
                  <span className="flex items-center gap-1">
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Menos" onClick={() => props.onChangeQty(line.key, -1)}>
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-6 text-center tabular-nums">{line.qty}</span>
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Mais" onClick={() => props.onChangeQty(line.key, 1)}>
                      <Plus className="h-3 w-3" />
                    </Button>
                  </span>
                  <span className="w-20 text-right tabular-nums">{formatKz(line.unitPrice * line.qty)}</span>
                </div>
                {line.optionLabels.length > 0 && (
                  <p className="text-xs text-muted-foreground">{line.optionLabels.join(', ')}</p>
                )}
              </li>
            ))}
          </ul>

          <div className="space-y-1">
            <Label htmlFor="cust-name">Seu nome *</Label>
            <Input id="cust-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cust-phone">Telefone (opcional)</Label>
            <Input id="cust-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cust-notes">Observações (opcional)</Label>
            <Input id="cust-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
          </div>

          <div className="flex justify-between border-t pt-2 text-sm">
            <span>Total</span>
            <strong>{formatKz(props.total)}</strong>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button
            className="w-full"
            disabled={!name || sending || props.pending}
            onClick={handleSubmit}
          >
            {sending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ShoppingBag className="mr-1 h-4 w-4" />}
            Enviar pedido · {formatKz(props.total)}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            O pagamento é feito no estabelecimento.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
