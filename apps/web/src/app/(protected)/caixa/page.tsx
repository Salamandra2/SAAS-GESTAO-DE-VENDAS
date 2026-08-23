'use client';

import { useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatKz, formatTime } from '@/lib/format';
import {
  useCashMovement,
  useCloseCashSession,
  useCurrentCashSession,
  useOpenCashSession,
} from '@/hooks/use-cash';

const MOVEMENT_LABELS: Record<string, string> = {
  SUPPLY_IN: 'Suprimento',
  WITHDRAWAL: 'Sangria',
  SALE_REFUND: 'Estorno',
  ADJUSTMENT: 'Ajuste',
};

export default function CaixaPage() {
  const sessionQuery = useCurrentCashSession();
  const openCash = useOpenCashSession();
  const closeCash = useCloseCashSession();
  const movement = useCashMovement(sessionQuery.data?.id);

  const [initialAmount, setInitialAmount] = useState('0');
  const [countedAmount, setCountedAmount] = useState('');
  const [movementKind, setMovementKind] = useState<'supplies' | 'withdrawals'>('supplies');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementReason, setMovementReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (sessionQuery.isLoading) {
    return <p className="text-sm text-muted-foreground">A carregar caixa...</p>;
  }

  const session = sessionQuery.data;

  async function handleOpen() {
    setError(null);
    try {
      await openCash.mutateAsync(Number(initialAmount) || 0);
    } catch {
      setError('Não foi possível abrir o caixa. Verifique se já não existe um caixa aberto.');
    }
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-md">
        <Card>
          <CardHeader>
            <CardTitle>Caixa fechado</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Abra o caixa para registar vendas em dinheiro, suprimentos e sangrias.
            </p>
            <div className="space-y-1">
              <Label htmlFor="initial">Valor de abertura</Label>
              <Input
                id="initial"
                type="number"
                min={0}
                step={100}
                value={initialAmount}
                onChange={(event) => setInitialAmount(event.target.value)}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" onClick={handleOpen} disabled={openCash.isPending}>
              Abrir caixa
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const summary = session.summary;
  const counted = Number(countedAmount) || 0;
  const expected = summary?.expectedAmount ?? session.expectedAmount ?? 0;
  const difference = Math.round((counted - expected) * 100) / 100;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Caixa aberto</h1>
          <p className="text-sm text-muted-foreground">
            Aberto às {formatTime(session.openedAt)}
            {session.user ? ` por ${session.user.name}` : ''}
          </p>
        </div>
        <Badge variant="default">Sessão ativa</Badge>
      </div>

      {summary && (
        <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
          {[
            { label: 'Abertura', value: summary.initialAmount },
            { label: 'Vendas (dinheiro)', value: summary.cashSales },
            { label: 'Vendas (cartão)', value: summary.cardSales },
            { label: 'Suprimentos', value: summary.supplies },
            { label: 'Sangrias', value: summary.withdrawals },
            { label: 'Esperado', value: summary.expectedAmount, highlight: true },
          ].map((item) => (
            <Card key={item.label}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p className={`mt-1 font-semibold ${item.highlight ? 'text-primary' : ''}`}>
                  {formatKz(item.value)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Movimentos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={movementKind === 'supplies' ? 'default' : 'outline'}
                onClick={() => setMovementKind('supplies')}
              >
                <ArrowUpCircle className="mr-1 h-4 w-4" /> Suprimento
              </Button>
              <Button
                size="sm"
                variant={movementKind === 'withdrawals' ? 'default' : 'outline'}
                onClick={() => setMovementKind('withdrawals')}
              >
                <ArrowDownCircle className="mr-1 h-4 w-4" /> Sangria
              </Button>
            </div>
            <div className="grid grid-cols-[1fr_1.5fr_auto] gap-2">
              <Input
                type="number"
                min={0}
                step={100}
                placeholder="Valor"
                value={movementAmount}
                onChange={(event) => setMovementAmount(event.target.value)}
              />
              <Input
                placeholder="Motivo"
                value={movementReason}
                onChange={(event) => setMovementReason(event.target.value)}
              />
              <Button
                disabled={
                  movement.isPending ||
                  !(Number(movementAmount) > 0) ||
                  movementReason.trim().length === 0
                }
                onClick={async () => {
                  setError(null);
                  try {
                    await movement.mutateAsync({
                      kind: movementKind,
                      amount: Number(movementAmount),
                      reason: movementReason.trim(),
                    });
                    setMovementAmount('');
                    setMovementReason('');
                  } catch {
                    setError('Falha ao registar movimento.');
                  }
                }}
              >
                Registar
              </Button>
            </div>

            {session.movements && session.movements.length > 0 ? (
              <ul className="divide-y rounded-md border">
                {session.movements.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between p-2 text-sm">
                    <div>
                      <p className="font-medium">
                        {MOVEMENT_LABELS[entry.type] ?? entry.type}
                        {entry.reason ? ` — ${entry.reason}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatTime(entry.createdAt)}</p>
                    </div>
                    <span
                      className={`font-semibold ${
                        entry.type === 'WITHDRAWAL' ? 'text-destructive' : 'text-green-600 dark:text-green-400'
                      }`}
                    >
                      {entry.type === 'WITHDRAWAL' ? '-' : '+'}
                      {formatKz(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Sem movimentos registados.</p>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Fechar caixa</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Valor esperado em gaveta: <strong>{formatKz(expected)}</strong>
            </p>
            <div className="space-y-1">
              <Label htmlFor="counted">Valor contado</Label>
              <Input
                id="counted"
                type="number"
                min={0}
                step={100}
                value={countedAmount}
                onChange={(event) => setCountedAmount(event.target.value)}
              />
            </div>
            {countedAmount !== '' && (
              <p
                className={`text-sm font-medium ${
                  difference === 0
                    ? 'text-green-600 dark:text-green-400'
                    : 'text-destructive'
                }`}
              >
                {difference === 0
                  ? 'Sem diferença.'
                  : difference > 0
                    ? `Sobre: ${formatKz(difference)}`
                    : `Falta: ${formatKz(Math.abs(difference))}`}
              </p>
            )}
            <Button
              className="w-full"
              variant="destructive"
              disabled={closeCash.isPending || countedAmount === ''}
              onClick={async () => {
                setError(null);
                try {
                  await closeCash.mutateAsync({ sessionId: session.id, countedAmount: counted });
                  setCountedAmount('');
                } catch {
                  setError('Falha ao fechar o caixa.');
                }
              }}
            >
              <Lock className="mr-2 h-4 w-4" />
              {closeCash.isPending ? 'A fechar...' : 'Fechar caixa'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
