'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, PackageSearch, Plus, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz, formatTime } from '@/lib/format';
import { UNIT_LABELS, type InventoryItemDto } from '@/lib/api-inventory';
import {
  useInventoryAlerts,
  useInventoryItems,
  useInventoryMovements,
  useInventoryMutations,
} from '@/hooks/use-inventory';

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  OK: { label: 'OK', className: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
  LOW: { label: 'Baixo', className: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300' },
  OUT: { label: 'Ruptura', className: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
};

interface ItemFormState {
  name: string;
  kind: string;
  unit: string;
  currentQty: string;
  minQty: string;
  maxQty: string;
  unitCost: string;
}

const EMPTY_ITEM_FORM: ItemFormState = {
  name: '',
  kind: 'INGREDIENT',
  unit: 'UN',
  currentQty: '0',
  minQty: '',
  maxQty: '',
  unitCost: '',
};

export default function EstoquePage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const can = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
  const manage = can('inventory.manage');
  const adjust = can('inventory.adjust');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showNewItem, setShowNewItem] = useState(false);
  const [itemForm, setItemForm] = useState<ItemFormState>(EMPTY_ITEM_FORM);
  const [movementTarget, setMovementTarget] = useState<InventoryItemDto | null>(null);
  const [historyTarget, setHistoryTarget] = useState<InventoryItemDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const itemsQuery = useInventoryItems({ page, search });
  const alertsQuery = useInventoryAlerts();
  const mutations = useInventoryMutations();

  const items = itemsQuery.data?.data ?? [];
  const meta = itemsQuery.data?.meta;

  async function handleCreateItem() {
    setError(null);
    if (!itemForm.name.trim()) return;
    try {
      await mutations.create.mutateAsync({
        name: itemForm.name.trim(),
        kind: itemForm.kind,
        unit: itemForm.unit,
        currentQty: Number(itemForm.currentQty) || 0,
        ...(itemForm.minQty !== '' ? { minQty: Number(itemForm.minQty) } : {}),
        ...(itemForm.maxQty !== '' ? { maxQty: Number(itemForm.maxQty) } : {}),
        ...(itemForm.unitCost !== '' ? { unitCost: Number(itemForm.unitCost) } : {}),
      });
      setShowNewItem(false);
      setItemForm(EMPTY_ITEM_FORM);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar insumo.');
    }
  }

  async function handleDelete(item: InventoryItemDto) {
    setError(null);
    try {
      await mutations.remove.mutateAsync(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao remover insumo.');
    }
  }

  return (
    <div className="space-y-4">
      {(alertsQuery.data ?? []).length > 0 && (
        <Card className="border-yellow-500/50">
          <CardHeader className="flex flex-row items-center gap-2 space-y-0 py-3">
            <AlertTriangle className="h-4 w-4 text-yellow-600" />
            <CardTitle className="text-sm font-semibold">
              Estoque crítico ({alertsQuery.data!.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 pt-0">
            {alertsQuery.data!.map((alert) => (
              <Badge
                key={alert.id}
                variant="outline"
                className={STATUS_STYLES[alert.status].className}
                title={`Mínimo: ${alert.minQty} ${UNIT_LABELS[alert.unit] ?? alert.unit}`}
              >
                {alert.name}: {alert.currentQty} {UNIT_LABELS[alert.unit] ?? alert.unit}
                {' → '}
                sugerido {alert.suggestedQty}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar insumo..."
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setPage(1);
                setSearch(searchInput.trim());
              }
            }}
            className="pl-9"
          />
        </div>
        {meta && <span className="text-sm text-muted-foreground">{meta.total} insumos</span>}
        {manage && (
          <Button size="sm" className="ml-auto" onClick={() => setShowNewItem(true)}>
            <Plus className="mr-1 h-4 w-4" /> Novo insumo
          </Button>
        )}
      </div>

      {itemsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar insumos...</p>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Nenhum insumo encontrado.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Insumo</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3 text-right">Stock</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Custo un.</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-accent/40">
                  <td className="px-4 py-3 font-medium">{item.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {{ INGREDIENT: 'Ingrediente', PRODUCT: 'Produto', PACKAGE: 'Embalagem', MATERIAL: 'Material' }[
                      item.kind
                    ] ?? item.kind}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {item.currentQty} {UNIT_LABELS[item.unit] ?? item.unit}
                    {item.minQty !== null && (
                      <span className="block text-xs text-muted-foreground">mín. {item.minQty}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className={STATUS_STYLES[item.status].className}>
                      {STATUS_STYLES[item.status].label}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {item.unitCost !== null ? formatKz(item.unitCost) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {adjust && (
                        <Button size="sm" variant="outline" onClick={() => setMovementTarget(item)}>
                          Movimentar
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Histórico"
                        onClick={() => setHistoryTarget(item)}
                      >
                        <PackageSearch className="h-4 w-4" />
                      </Button>
                      {manage && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive"
                          aria-label="Remover"
                          onClick={() => handleDelete(item)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground">
            {meta.page} / {meta.totalPages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= meta.totalPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {/* Novo insumo */}
      {showNewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Novo insumo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="item-name">Nome *</Label>
                <Input
                  id="item-name"
                  value={itemForm.name}
                  onChange={(event) => setItemForm({ ...itemForm, name: event.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="item-kind">Tipo</Label>
                  <select
                    id="item-kind"
                    value={itemForm.kind}
                    onChange={(event) => setItemForm({ ...itemForm, kind: event.target.value })}
                    className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                  >
                    <option value="INGREDIENT">Ingrediente</option>
                    <option value="PRODUCT">Produto</option>
                    <option value="PACKAGE">Embalagem</option>
                    <option value="MATERIAL">Material</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="item-unit">Unidade</Label>
                  <select
                    id="item-unit"
                    value={itemForm.unit}
                    onChange={(event) => setItemForm({ ...itemForm, unit: event.target.value })}
                    className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                  >
                    {Object.entries(UNIT_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="item-qty">Stock inicial</Label>
                  <Input
                    id="item-qty"
                    type="number"
                    step="0.001"
                    value={itemForm.currentQty}
                    onChange={(event) => setItemForm({ ...itemForm, currentQty: event.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="item-min">Mínimo</Label>
                  <Input
                    id="item-min"
                    type="number"
                    min={0}
                    step="0.001"
                    value={itemForm.minQty}
                    onChange={(event) => setItemForm({ ...itemForm, minQty: event.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="item-max">Máximo</Label>
                  <Input
                    id="item-max"
                    type="number"
                    min={0}
                    step="0.001"
                    value={itemForm.maxQty}
                    onChange={(event) => setItemForm({ ...itemForm, maxQty: event.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="item-cost">Custo por unidade</Label>
                <Input
                  id="item-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  value={itemForm.unitCost}
                  onChange={(event) => setItemForm({ ...itemForm, unitCost: event.target.value })}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setShowNewItem(false)}>
                  Cancelar
                </Button>
                <Button disabled={!itemForm.name.trim() || mutations.create.isPending} onClick={handleCreateItem}>
                  Criar
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {movementTarget && (
        <MovementModal item={movementTarget} onClose={() => setMovementTarget(null)} />
      )}
      {historyTarget && <HistoryModal item={historyTarget} onClose={() => setHistoryTarget(null)} />}
    </div>
  );
}

function MovementModal(props: { item: InventoryItemDto; onClose: () => void }) {
  const mutations = useInventoryMutations();
  const [type, setType] = useState<'IN' | 'OUT' | 'ADJUSTMENT' | 'LOSS'>('IN');
  const [qty, setQty] = useState('');
  const [countedQty, setCountedQty] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    try {
      await mutations.register.mutateAsync({
        itemId: props.item.id,
        type,
        ...(type === 'ADJUSTMENT' ? { countedQty: Number(countedQty), reason } : {}),
        ...(type !== 'ADJUSTMENT' ? { qty: Number(qty) } : {}),
        ...(type === 'IN' && unitCost !== '' ? { unitCost: Number(unitCost) } : {}),
        ...(reason ? { reason } : {}),
      });
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao registar movimento.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Movimentar — {props.item.name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Stock atual: {props.item.currentQty} {UNIT_LABELS[props.item.unit] ?? props.item.unit}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['IN', 'Entrada'],
                ['OUT', 'Saída'],
                ['ADJUSTMENT', 'Ajuste'],
                ['LOSS', 'Perda'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setType(value)}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  type === value ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {type === 'ADJUSTMENT' ? (
            <div className="space-y-1">
              <Label htmlFor="counted">Quantidade contada *</Label>
              <Input
                id="counted"
                type="number"
                min={0}
                step="0.001"
                value={countedQty}
                onChange={(event) => setCountedQty(event.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="mv-qty">Quantidade *</Label>
              <Input
                id="mv-qty"
                type="number"
                min={0}
                step="0.001"
                value={qty}
                onChange={(event) => setQty(event.target.value)}
              />
            </div>
          )}

          {type === 'IN' && (
            <div className="space-y-1">
              <Label htmlFor="mv-cost">Custo unitário (opcional)</Label>
              <Input
                id="mv-cost"
                type="number"
                min={0}
                step="0.01"
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
              />
            </div>
          )}

          {(type === 'ADJUSTMENT' || type === 'OUT' || type === 'LOSS') && (
            <div className="space-y-1">
              <Label htmlFor="mv-reason">Motivo{type === 'ADJUSTMENT' ? ' *' : ''}</Label>
              <Input
                id="mv-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Ex.: contagem física, vencimento..."
              />
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={props.onClose}>
              Cancelar
            </Button>
            <Button
              disabled={
                mutations.register.isPending ||
                (type === 'ADJUSTMENT'
                  ? countedQty === '' || reason.trim().length < 3
                  : !(Number(qty) > 0))
              }
              onClick={handleSubmit}
            >
              Registar movimento
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function HistoryModal(props: { item: InventoryItemDto; onClose: () => void }) {
  const movementsQuery = useInventoryMovements({ itemId: props.item.id });
  const movements = movementsQuery.data?.data ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
      <Card className="max-h-[80vh] w-full max-w-lg overflow-y-auto">
        <CardHeader>
          <CardTitle>Histórico — {props.item.name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {movements.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem movimentos.</p>
          ) : (
            movements.map((movement) => (
              <div key={movement.id} className="flex items-center justify-between rounded-md border p-2 text-sm">
                <div>
                  <p className="font-medium">
                    {{
                      IN: 'Entrada',
                      OUT: 'Saída',
                      SALE: 'Venda',
                      ADJUSTMENT: 'Ajuste',
                      LOSS: 'Perda',
                      EXPIRY: 'Vencimento',
                      TRANSFER_IN: 'Transferência +',
                      TRANSFER_OUT: 'Transferência −',
                    }[movement.type] ?? movement.type}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatTime(movement.createdAt)}
                    {movement.userName ? ` · ${movement.userName}` : ''}
                    {movement.reason ? ` · ${movement.reason}` : ''}
                    {movement.refType === 'ORDER' ? ' · via pedido' : ''}
                  </p>
                </div>
                <span className="font-medium tabular-nums">
                  {movement.type === 'IN' || movement.type === 'TRANSFER_IN' ? '+' : '−'}
                  {movement.qty} {UNIT_LABELS[movement.unit] ?? movement.unit}
                </span>
              </div>
            ))
          )}
          <div className="flex justify-end pt-2">
            <Button variant="outline" onClick={props.onClose}>
              Fechar
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
