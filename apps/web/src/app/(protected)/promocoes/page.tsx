'use client';

import { useState } from 'react';
import { BadgePercent, Plus, Tag, Ticket, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz } from '@/lib/format';
import {
  PROMO_TYPE_LABELS,
  SCOPE_LABELS,
  type PromotionDto,
  type PromotionInput,
} from '@/lib/api-promotions';
import { usePromotionMutations, usePromotions } from '@/hooks/use-promotions';
import { fetchProducts } from '@/lib/api-products';

const DAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function PromocoesPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const canManage = permissions.includes('*') || permissions.includes('promotions.manage');

  const promotionsQuery = usePromotions();
  const mutations = usePromotionMutations();
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  async function toggle(promotion: PromotionDto) {
    setError(null);
    try {
      await mutations.update.mutateAsync({ id: promotion.id, input: { active: !promotion.active } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao atualizar promoção.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Promoções e cupons</h1>
        {canManage && (
          <Button onClick={() => setShowForm(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Nova promoção
          </Button>
        )}
      </div>

      {promotionsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar promoções...</p>
      ) : (promotionsQuery.data?.length ?? 0) === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Nenhuma promoção cadastrada.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {(promotionsQuery.data ?? []).map((promotion) => (
            <Card key={promotion.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="flex items-center gap-2">
                    <BadgePercent className="h-4 w-4" />
                    {promotion.name}
                  </span>
                  <Badge
                    variant="outline"
                    className={`cursor-pointer ${
                      promotion.active
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                    onClick={() => canManage && toggle(promotion)}
                  >
                    {promotion.active ? 'Ativa' : 'Inativa'}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  <span className="font-medium text-foreground">{PROMO_TYPE_LABELS[promotion.type]}</span>
                  {promotion.value != null && <span>{formatKz(Number(promotion.value))}</span>}
                  <span>Escopo: {SCOPE_LABELS[promotion.scope]}</span>
                  {promotion.scopeProductName && <span>({promotion.scopeProductName})</span>}
                  {promotion.freeProductName && <span>Brinde: {promotion.freeProductName}</span>}
                  {promotion.minOrderValue != null && <span>Mínimo: {formatKz(promotion.minOrderValue)}</span>}
                  {promotion.usageLimit != null && (
                    <span>
                      Usos: {promotion.usedCount}/{promotion.usageLimit}
                    </span>
                  )}
                  {promotion.endsAt && (
                    <span>Até {new Date(promotion.endsAt).toLocaleDateString('pt-PT')}</span>
                  )}
                  {promotion.daysHours && (
                    <span>
                      Janela: {promotion.daysHours.days.map((day) => DAY_LABELS[day]).join('/')}{' '}
                      {promotion.daysHours.start}–{promotion.daysHours.end}
                    </span>
                  )}
                </div>

                {promotion.coupons.length > 0 && (
                  <div className="space-y-1 rounded-md border p-2">
                    {promotion.coupons.map((coupon) => (
                      <div key={coupon.id} className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-mono text-xs font-semibold">
                          <Ticket className="h-3.5 w-3.5" />
                          {coupon.code}
                        </span>
                        <span className="flex items-center gap-2 text-xs text-muted-foreground">
                          {coupon.maxUses != null ? `${coupon.uses}/${coupon.maxUses}` : `${coupon.uses} usos`}
                          {!coupon.active && <Badge variant="outline">Inativo</Badge>}
                          {canManage && (
                            <button
                              aria-label="Remover cupom"
                              className="hover:text-destructive"
                              onClick={async () => {
                                try {
                                  await mutations.removeCoupon.mutateAsync(coupon.id);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Falha ao remover cupom.');
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {canManage && (
                  <CouponForm
                    onSubmit={async (input) => {
                      await mutations.addCoupon.mutateAsync({ promotionId: promotion.id, ...input });
                    }}
                  />
                )}

                {canManage && (
                  <div className="flex justify-end pt-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={async () => {
                        if (!confirm(`Remover promoção "${promotion.name}"?`)) return;
                        try {
                          await mutations.remove.mutateAsync(promotion.id);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Falha ao remover.');
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {showForm && (
        <PromotionFormModal
          onClose={() => setShowForm(false)}
          onSubmit={async (input) => {
            await mutations.create.mutateAsync(input);
            setShowForm(false);
          }}
        />
      )}
    </div>
  );
}

function CouponForm({ onSubmit }: { onSubmit: (input: { code: string; maxUses?: number }) => Promise<unknown> }) {
  const [code, setCode] = useState('');
  const [maxUses, setMaxUses] = useState('');
  return (
    <div className="flex gap-2">
      <Input
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        placeholder="Código cupom"
        className="h-8 flex-1 font-mono text-xs uppercase"
      />
      <Input
        value={maxUses}
        onChange={(event) => setMaxUses(event.target.value)}
        placeholder="Máx."
        inputMode="numeric"
        className="h-8 w-16"
      />
      <Button
        size="sm"
        variant="outline"
        disabled={code.trim().length < 3}
        onClick={async () => {
          await onSubmit({ code: code.trim(), ...(maxUses ? { maxUses: Number(maxUses) } : {}) });
          setCode('');
          setMaxUses('');
        }}
      >
        Criar cupom
      </Button>
    </div>
  );
}

function PromotionFormModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (input: PromotionInput) => Promise<unknown>;
}) {
  const [form, setForm] = useState({
    name: '',
    type: 'PERCENT',
    value: '',
    scope: 'ALL',
    scopeProductId: '',
    freeProductId: '',
    endsAt: '',
    minOrderValue: '',
    usageLimit: '',
  });
  const productsQuery = useProductsLite();

  function payload(): PromotionInput {
    const base: PromotionInput = {
      name: form.name.trim(),
      type: form.type,
      scope: form.scope,
    };
    if (form.value) base.value = Number(form.value);
    if (form.scope === 'PRODUCT' && form.scopeProductId) base.scopeProductId = form.scopeProductId;
    if ((form.type === 'FREE_PRODUCT' || form.scope === 'PRODUCT') && form.freeProductId)
      base.freeProductId = form.freeProductId;
    if (form.endsAt) base.endsAt = new Date(`${form.endsAt}T23:59:59`).toISOString();
    if (form.minOrderValue) base.minOrderValue = Number(form.minOrderValue);
    if (form.usageLimit) base.usageLimit = Number(form.usageLimit);
    return base;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4" role="dialog">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Nova promoção</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
            <div className="space-y-1">
              <Label>Nome *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Tipo</Label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                >
                  {Object.entries(PROMO_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{form.type === 'FIXED' ? 'Valor (Kz)' : 'Percentual'}</Label>
                {form.type !== 'FREE_PRODUCT' ? (
                  <Input
                    value={form.value}
                    onChange={(e) => setForm({ ...form, value: e.target.value })}
                    inputMode="decimal"
                  />
                ) : (
                  <Input disabled placeholder="—" />
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Escopo</Label>
                <select
                  value={form.scope}
                  onChange={(e) => setForm({ ...form, scope: e.target.value })}
                  className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                >
                  {Object.entries(SCOPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{form.scope === 'PRODUCT' ? 'Produto do escopo' : 'Produto grátis'}</Label>
                {form.scope === 'PRODUCT' || form.type === 'FREE_PRODUCT' ? (
                  <select
                    value={form.scope === 'PRODUCT' ? form.scopeProductId : form.freeProductId}
                    onChange={(e) =>
                      setForm(
                        form.scope === 'PRODUCT'
                          ? { ...form, scopeProductId: e.target.value }
                          : { ...form, freeProductId: e.target.value },
                      )
                    }
                    className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                  >
                    <option value="">Escolher…</option>
                    {(productsQuery.data?.data ?? []).map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input disabled placeholder="—" />
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Termina em</Label>
                <Input type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Pedido mín.</Label>
                <Input
                  value={form.minOrderValue}
                  onChange={(e) => setForm({ ...form, minOrderValue: e.target.value })}
                  inputMode="numeric"
                />
              </div>
              <div className="space-y-1">
                <Label>Limite usos</Label>
                <Input
                  value={form.usageLimit}
                  onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                  inputMode="numeric"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button disabled={!form.name.trim()} onClick={() => onSubmit(payload())}>
                <Tag className="mr-2 h-4 w-4" />
                Criar
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function useProductsLite() {
  return useQuery({
    queryKey: ['products', 'lite'],
    queryFn: () => fetchProducts({}),
  });
}
