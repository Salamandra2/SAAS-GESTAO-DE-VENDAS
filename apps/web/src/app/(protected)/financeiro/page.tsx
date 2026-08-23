'use client';

import { useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Check, Plus, Trash2 } from 'lucide-react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz, formatDate } from '@/lib/format';
import type { TransactionDto, TransactionInput } from '@/lib/api-finance';
import {
  useFinanceCategories,
  useFinanceMutations,
  useFinanceSummary,
  useTransactions,
} from '@/hooks/use-finance';

export default function FinanceiroPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const canManage = permissions.includes('*') || permissions.includes('finance.manage');

  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const [from, setFrom] = useState(iso(monthStart));
  const [to, setTo] = useState(iso(today));
  const [page, setPage] = useState(1);
  const [directionFilter, setDirectionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const summaryQuery = useFinanceSummary({ from: iso(monthStart), to: iso(today) });
  const transactionsQuery = useTransactions({
    page,
    direction: directionFilter || undefined,
    status: statusFilter || undefined,
  });
  const mutations = useFinanceMutations();

  const transactions = transactionsQuery.data?.data ?? [];
  const meta = transactionsQuery.data?.meta;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Financeiro</h1>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="w-40"
            aria-label="De"
          />
          <Input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="w-40"
            aria-label="Até"
          />
          {canManage && (
            <Button onClick={() => setShowForm(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Lançamento
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Receitas (mês)" value={summaryQuery.data?.incomePaid ?? 0} tone="text-green-600" icon={<ArrowUpCircle className="h-4 w-4" />} />
        <StatCard label="Despesas (mês)" value={summaryQuery.data?.expensePaid ?? 0} tone="text-red-600" icon={<ArrowDownCircle className="h-4 w-4" />} />
        <StatCard
          label="Saldo (mês)"
          value={summaryQuery.data?.balance ?? 0}
          tone={(summaryQuery.data?.balance ?? 0) >= 0 ? 'text-green-600' : 'text-red-600'}
        />
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">Pendente</p>
          <p className="mt-1 text-sm">
            <span className="text-green-600">+{formatKz(summaryQuery.data?.pendingIncome ?? 0)}</span>
            {' / '}
            <span className="text-red-600">-{formatKz(summaryQuery.data?.pendingExpense ?? 0)}</span>
          </p>
        </div>
      </div>

      {(summaryQuery.data?.byCategory.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Por categoria (mês)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {summaryQuery.data!.byCategory.map((row) => (
              <div key={`${row.categoryId}-${row.direction}`} className="flex justify-between">
                <span className="flex items-center gap-2">
                  {row.direction === 'INCOME' ? (
                    <ArrowUpCircle className="h-3.5 w-3.5 text-green-600" />
                  ) : (
                    <ArrowDownCircle className="h-3.5 w-3.5 text-red-600" />
                  )}
                  {row.name}
                </span>
                <span className={row.direction === 'INCOME' ? 'text-green-600' : 'text-red-600'}>
                  {row.direction === 'INCOME' ? '+' : '-'}
                  {formatKz(row.total)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={directionFilter}
          onChange={(event) => {
            setDirectionFilter(event.target.value);
            setPage(1);
          }}
          className="rounded-md border bg-card px-3 py-2 text-sm"
          aria-label="Filtrar por direção"
        >
          <option value="">Receitas e despesas</option>
          <option value="INCOME">Receitas</option>
          <option value="EXPENSE">Despesas</option>
        </select>
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          className="rounded-md border bg-card px-3 py-2 text-sm"
          aria-label="Filtrar por status"
        >
          <option value="">Todos os status</option>
          <option value="PAID">Pago</option>
          <option value="PENDING">Pendente</option>
        </select>
      </div>

      {transactionsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar transações...</p>
      ) : transactions.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Sem transações no período.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Descrição</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3">Venc./Pag.</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Valor</th>
                {canManage && <th className="px-4 py-3 text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {transactions.map((transaction) => (
                <TransactionRow
                  key={transaction.id}
                  transaction={transaction}
                  canManage={canManage}
                  onMarkPaid={async () => {
                    setError(null);
                    try {
                      await mutations.markPaid.mutateAsync(transaction.id);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Falha ao marcar como pago.');
                    }
                  }}
                  onDelete={async () => {
                    if (!confirm(`Remover "${transaction.description}"?`)) return;
                    setError(null);
                    try {
                      await mutations.removeTransaction.mutateAsync(transaction.id);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Falha ao remover.');
                    }
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground">
            {meta.page} / {meta.totalPages}
          </span>
          <Button size="sm" variant="outline" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {showForm && (
        <TransactionFormModal
          onClose={() => setShowForm(false)}
          onSubmit={async (input) => {
            await mutations.createTransaction.mutateAsync(input);
            setShowForm(false);
          }}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className={`mt-1 text-xl font-semibold ${tone}`}>{formatKz(value)}</p>
    </div>
  );
}

function TransactionRow({
  transaction,
  canManage,
  onMarkPaid,
  onDelete,
}: {
  transaction: TransactionDto;
  canManage: boolean;
  onMarkPaid: () => void;
  onDelete: () => void;
}) {
  return (
    <tr className="hover:bg-accent/40">
      <td className="px-4 py-3 font-medium">{transaction.description}</td>
      <td className="px-4 py-3 text-muted-foreground">{transaction.categoryName ?? '—'}</td>
      <td className="px-4 py-3 text-muted-foreground">
        {formatDate(transaction.paidAt ?? transaction.dueDate)}
      </td>
      <td className="px-4 py-3">
        <Badge variant="outline" className={transaction.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}>
          {transaction.status === 'PAID' ? 'Pago' : 'Pendente'}
        </Badge>
      </td>
      <td className={`px-4 py-3 text-right font-medium ${transaction.direction === 'INCOME' ? 'text-green-600' : 'text-red-600'}`}>
        {transaction.direction === 'INCOME' ? '+' : '-'}
        {formatKz(transaction.amount)}
      </td>
      {canManage && (
        <td className="px-4 py-3">
          <div className="flex justify-end gap-1">
            {transaction.status === 'PENDING' && (
              <Button size="sm" variant="outline" onClick={onMarkPaid}>
                <Check className="mr-1 h-3.5 w-3.5" />
                Pagar
              </Button>
            )}
            {transaction.status !== 'PAID' && (
              <Button size="sm" variant="ghost" className="text-destructive" onClick={onDelete}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </td>
      )}
    </tr>
  );
}

function TransactionFormModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (input: TransactionInput) => Promise<unknown>;
}) {
  const categoriesQuery = useFinanceCategories();
  const [form, setForm] = useState({
    direction: 'EXPENSE',
    categoryId: '',
    description: '',
    amount: '',
    dueDate: '',
    status: 'PAID',
    method: 'CASH',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4" role="dialog">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Novo lançamento</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Tipo</Label>
                <select
                  value={form.direction}
                  onChange={(e) => setForm({ ...form, direction: e.target.value })}
                  className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                >
                  <option value="EXPENSE">Despesa</option>
                  <option value="INCOME">Receita</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Categoria</Label>
                <select
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                >
                  <option value="">Sem categoria</option>
                  {(categoriesQuery.data ?? [])
                    .filter((category) => category.direction === form.direction)
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Descrição *</Label>
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Valor *</Label>
                <Input value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} inputMode="decimal" />
              </div>
              <div className="space-y-1">
                <Label>Status</Label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                >
                  <option value="PAID">Pago</option>
                  <option value="PENDING">Pendente</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>{form.status === 'PAID' ? 'Data pago' : 'Vencimento'}</Label>
                <Input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                disabled={!form.description.trim() || !Number(form.amount)}
                onClick={() => {
                  const input: TransactionInput = {
                    direction: form.direction,
                    description: form.description.trim(),
                    amount: Number(form.amount),
                    ...(form.categoryId ? { categoryId: form.categoryId } : {}),
                    status: form.status === 'PAID' ? 'PAID' : 'PENDING',
                  };
                  if (form.status === 'PAID') {
                    input.paidAt = form.dueDate
                      ? new Date(`${form.dueDate}T12:00:00`).toISOString()
                      : new Date().toISOString();
                  } else if (form.dueDate) {
                    input.dueDate = new Date(`${form.dueDate}T12:00:00`).toISOString();
                  }
                  return onSubmit(input);
                }}
              >
                Guardar
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
