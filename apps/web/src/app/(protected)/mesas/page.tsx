'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Armchair, Plus, RefreshCcw, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz } from '@/lib/format';
import { createOrder, fetchPosProducts, type PosProduct } from '@/lib/api-pos';
import {
  TABLE_STATUS_LABELS,
  type TableItem,
} from '@/lib/api-tables';
import { useTableMutations, useTables } from '@/hooks/use-tables';
import { useOrders, usePayOrder } from '@/hooks/use-orders';

const STATUS_STYLES: Record<string, string> = {
  FREE: 'border-green-500/40 bg-green-500/5 hover:border-green-500',
  OCCUPIED: 'border-orange-500/50 bg-orange-500/5 hover:border-orange-500',
  RESERVED: 'border-blue-500/50 bg-blue-500/5 hover:border-blue-500',
  AWAITING_PAYMENT: 'border-purple-500/50 bg-purple-500/5 hover:border-purple-500',
};

interface ComandaItem {
  productId: string;
  name: string;
  price: number;
  qty: number;
}

export default function MesasPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const can = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
  const queryClient = useQueryClient();

  const tablesQuery = useTables();
  const tables = tablesQuery.data ?? [];
  const ordersQuery = useOrders({ page: 1 });
  const openOrders = (ordersQuery.data?.data ?? []).filter((order) =>
    ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'].includes(order.status) && order.tableName,
  );
  const payMutation = usePayOrder();
  const mutations = useTableMutations();

  const [showNewTable, setShowNewTable] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableSeats, setNewTableSeats] = useState('4');
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [comandaItems, setComandaItems] = useState<ComandaItem[]>([]);
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingComanda, setSavingComanda] = useState(false);
  const [transferMode, setTransferMode] = useState<TableItem | null>(null);
  const [mergeTarget, setMergeTarget] = useState<TableItem | null>(null);

  async function selectTable(table: TableItem) {
    setError(null);
    setSelectedTable(table);
    setComandaItems([]);
    if (products.length === 0) {
      try {
        setProducts(await fetchPosProducts());
      } catch {
        /* produtos ficam vazios */
      }
    }
  }

  async function handleCreateTable() {
    setError(null);
    try {
      await mutations.create.mutateAsync({ name: newTableName.trim(), seats: Number(newTableSeats) || 4 });
      setShowNewTable(false);
      setNewTableName('');
      setNewTableSeats('4');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar mesa.');
    }
  }

  function addItemToComanda(product: PosProduct) {
    setComandaItems((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) {
        return current.map((item) =>
          item.productId === product.id ? { ...item, qty: item.qty + 1 } : item,
        );
      }
      return [
        ...current,
        { productId: product.id, name: product.name, price: product.promoPrice ?? product.price, qty: 1 },
      ];
    });
  }

  async function handleCreateComanda() {
    if (!selectedTable || comandaItems.length === 0) return;
    setError(null);
    setSavingComanda(true);
    try {
      await createOrder({
        type: 'TABLE',
        tableId: selectedTable.id,
        items: comandaItems.map((item) => ({ productId: item.productId, qty: item.qty })),
      });
      setComandaItems([]);
      await queryClient.invalidateQueries({ queryKey: ['tables'] });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      setSelectedTable({ ...selectedTable, status: 'OCCUPIED', openOrdersCount: selectedTable.openOrdersCount + 1 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao abrir comanda.');
    } finally {
      setSavingComanda(false);
    }
  }

  const tableOpenOrders = selectedTable
    ? openOrders.filter((order) => order.tableName === selectedTable.name)
    : [];
  const comandaTotal = comandaItems.reduce((sum, item) => sum + item.price * item.qty, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {(Object.entries(TABLE_STATUS_LABELS) as [string, string][]).map(([status, label]) => (
            <span key={status} className="flex items-center gap-1.5">
              <span className={`inline-block h-3 w-3 rounded-sm border ${STATUS_STYLES[status]}`} />
              {label}
            </span>
          ))}
        </div>
        {can('tables.manage') && (
          <Button size="sm" variant="outline" onClick={() => setShowNewTable(true)}>
            <Plus className="mr-1 h-4 w-4" /> Nova mesa
          </Button>
        )}
      </div>

      {tablesQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar mesas...</p>
      ) : tables.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Nenhuma mesa cadastrada. Crie a primeira para começar.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {tables.map((table) => (
            <button
              key={table.id}
              type="button"
              onClick={() => {
                if (transferMode && table.status === 'FREE' && table.id !== transferMode.id) {
                  mutations.transfer.mutate(
                    { id: transferMode.id, targetTableId: table.id },
                    {
                      onSuccess: () => {
                        setTransferMode(null);
                        setSelectedTable(null);
                      },
                      onError: (err) => setError(err.message),
                    },
                  );
                  return;
                }
                if (mergeTarget && table.openOrdersCount >= 0 && table.id !== mergeTarget.id) {
                  mutations.merge.mutate(
                    { id: table.id, sourceTableId: mergeTarget.id },
                    {
                      onSuccess: () => {
                        setMergeTarget(null);
                        setSelectedTable(null);
                      },
                      onError: (err) => setError(err.message),
                    },
                  );
                  return;
                }
                void selectTable(table);
              }}
              className={`rounded-xl border p-4 text-left transition-colors ${STATUS_STYLES[table.status]}`}
            >
              <div className="flex items-center justify-between">
                <Armchair className="h-5 w-5" />
                <span className="text-xs font-semibold">{TABLE_STATUS_LABELS[table.status]}</span>
              </div>
              <p className="mt-2 font-semibold">{table.name}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Users className="h-3 w-3" /> {table.seats} lugares
              </p>
              {table.openOrdersCount > 0 && (
                <p className="mt-1 text-xs font-medium">
                  {table.openOrdersCount} comanda(s) · {formatKz(table.openTotal)}
                </p>
              )}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {(transferMode || mergeTarget) && (
        <p className="rounded-md border border-dashed p-2 text-sm text-muted-foreground">
          {transferMode
            ? `Transferindo comanda de ${transferMode.name}: clique numa mesa livre...`
            : `Unificando: clique na mesa que receberá as comandas de ${mergeTarget!.name}...`}{' '}
          <button
            className="underline"
            onClick={() => {
              setTransferMode(null);
              setMergeTarget(null);
            }}
          >
            cancelar
          </button>
        </p>
      )}

      {/* Painel da mesa/comanda */}
      {selectedTable && !transferMode && !mergeTarget && (
        <Card className="fixed inset-y-0 right-0 z-40 w-full max-w-md overflow-y-auto rounded-none border-l md:inset-y-14">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>{selectedTable.name}</CardTitle>
            <Button size="icon" variant="ghost" onClick={() => setSelectedTable(null)} aria-label="Fechar">
              ✕
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {tableOpenOrders.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Comandas abertas</h3>
                {tableOpenOrders.map((order) => (
                  <div key={order.id} className="flex items-center justify-between rounded-md border p-2 text-sm">
                    <span>Pedido #{order.number}</span>
                    <span className="font-medium">{formatKz(order.total)}</span>
                    {can('pos.use') && (
                      <Button
                        size="sm"
                        disabled={payMutation.isPending || order.total === 0}
                        onClick={async () => {
                          setError(null);
                          try {
                            await payMutation.mutateAsync({
                              id: order.id,
                              payments: [{ method: 'CARD_CREDIT', amount: order.total }],
                            });
                            await queryClient.invalidateQueries({ queryKey: ['tables'] });
                            setSelectedTable(null);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Falha no pagamento.');
                          }
                        }}
                      >
                        Pagar
                      </Button>
                    )}
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">
                  Pagamento via TPA encerra a comanda e libera a mesa quando for a última. Para dinheiro,
                  finalize pelo PDV.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhuma comanda aberta.</p>
            )}

            {can('orders.create') && products.length > 0 && (
              <div className="space-y-2 border-t pt-4">
                <h3 className="text-sm font-semibold">Adicionar itens</h3>
                <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                  {products.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addItemToComanda(product)}
                      className="flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left text-sm hover:bg-accent"
                    >
                      <span>{product.name}</span>
                      <span className="font-medium">{formatKz(product.promoPrice ?? product.price)}</span>
                    </button>
                  ))}
                </div>

                {comandaItems.length > 0 && (
                  <ul className="space-y-1 border-t pt-2 text-sm">
                    {comandaItems.map((item) => (
                      <li key={item.productId} className="flex items-center justify-between">
                        <span>
                          {item.qty}× {item.name}
                        </span>
                        <div className="flex items-center gap-2">
                          <span>{formatKz(item.price * item.qty)}</span>
                          <button
                            aria-label="Remover item"
                            onClick={() =>
                              setComandaItems((current) =>
                                current.filter((c) => c.productId !== item.productId),
                              )
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </button>
                        </div>
                      </li>
                    ))}
                    <li className="flex justify-between border-t pt-2 font-bold">
                      <span>Total</span>
                      <span>{formatKz(comandaTotal)}</span>
                    </li>
                  </ul>
                )}

                <Button
                  className="w-full"
                  size="sm"
                  disabled={comandaItems.length === 0 || savingComanda}
                  onClick={handleCreateComanda}
                >
                  {savingComanda
                    ? 'A guardar...'
                    : tableOpenOrders.length > 0
                      ? 'Adicionar nova comanda'
                      : 'Abrir comanda'}
                </Button>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t pt-4">
              {can('tables.transfer_split') && selectedTable.openOrdersCount > 0 && (
                <Button size="sm" variant="outline" onClick={() => setTransferMode(selectedTable)}>
                  <RefreshCcw className="mr-1 h-3.5 w-3.5" /> Transferir
                </Button>
              )}
              {can('tables.manage') && selectedTable.openOrdersCount === 0 && selectedTable.status !== 'RESERVED' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutations.update.mutate(
                      { id: selectedTable.id, input: { status: 'RESERVED' } },
                      {
                        onSuccess: () =>
                          setSelectedTable({ ...selectedTable, status: 'RESERVED' }),
                      },
                    )
                  }
                >
                  Reservar
                </Button>
              )}
              {can('tables.manage') &&
                (selectedTable.status === 'RESERVED' || selectedTable.status === 'AWAITING_PAYMENT') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      mutations.update.mutate(
                        { id: selectedTable.id, input: { status: 'FREE' } },
                        {
                          onSuccess: () => setSelectedTable({ ...selectedTable, status: 'FREE' }),
                        },
                      )
                    }
                  >
                    Liberar reserva
                  </Button>
                )}
              {can('tables.manage') && selectedTable.openOrdersCount === 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={async () => {
                    try {
                      await mutations.remove.mutateAsync(selectedTable.id);
                      setSelectedTable(null);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Falha ao remover mesa.');
                    }
                  }}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> Remover mesa
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modal nova mesa */}
      {showNewTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
          <Card className="w-full max-w-sm">
            <CardHeader>
              <CardTitle>Nova mesa</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="table-name">Nome</Label>
                <Input
                  id="table-name"
                  value={newTableName}
                  onChange={(event) => setNewTableName(event.target.value)}
                  placeholder="Ex.: Mesa 12"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="table-seats">Lugares</Label>
                <Input
                  id="table-seats"
                  type="number"
                  min={1}
                  max={30}
                  value={newTableSeats}
                  onChange={(event) => setNewTableSeats(event.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowNewTable(false)}>
                  Cancelar
                </Button>
                <Button disabled={newTableName.trim().length === 0} onClick={handleCreateTable}>
                  Criar
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
