'use client';

import { useState } from 'react';
import { ListPlus, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionGroups, useOptionMutations } from '@/hooks/use-products';
import { formatKz } from '@/lib/format';
import type { OptionGroupDto } from '@/lib/api-products';

export function OptionsModal(props: {
  product: { id: string; name: string };
  onClose: () => void;
}) {
  const groupsQuery = useOptionGroups(props.product.id);
  const mutations = useOptionMutations();
  const [error, setError] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState({ name: '', selection: 'SINGLE', required: false });
  const [optionForms, setOptionForms] = useState<Record<string, { name: string; extraPrice: string }>>({});

  const groups = groupsQuery.data ?? [];

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na operação.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
      <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto">
        <CardHeader>
          <CardTitle>Opções — {props.product.name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Grupos de personalização (ex.: ponto da carne, adicionais). SINGLE permite uma escolha;
            MULTIPLE várias. Obrigatório exige seleção no cardápio digital.
          </p>

          {groupsQuery.isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}

          {groups.map((group) => (
            <GroupEditor
              key={group.id}
              group={group}
              optionForm={optionForms[group.id] ?? { name: '', extraPrice: '' }}
              setOptionForm={(next) =>
                setOptionForms((current) => ({ ...current, [group.id]: next }))
              }
              error={error}
              busy={mutations.createOption.isPending || mutations.removeOption.isPending}
              onToggleActive={(active) =>
                run(() => mutations.updateGroup.mutateAsync({ groupId: group.id, input: { active } }))
              }
              onRemoveGroup={() => {
                if (confirm(`Remover grupo "${group.name}" e todas as suas opções?`)) {
                  void run(() => mutations.removeGroup.mutateAsync(group.id));
                }
              }}
              onAddOption={() =>
                run(async () => {
                  const form = optionForms[group.id];
                  if (!form?.name.trim()) return;
                  await mutations.createOption.mutateAsync({
                    groupId: group.id,
                    input: {
                      name: form.name.trim(),
                      ...(form.extraPrice !== '' ? { extraPrice: Number(form.extraPrice) } : {}),
                    },
                  });
                  setOptionForms((current) => ({ ...current, [group.id]: { name: '', extraPrice: '' } }));
                })
              }
              onRemoveOption={(optionId) => run(() => mutations.removeOption.mutateAsync(optionId))}
              onSetDefault={(optionId) => run(() => mutations.updateOption.mutateAsync({ optionId, input: { isDefault: true } }))}
            />
          ))}

          <div className="space-y-2 rounded-md border border-dashed p-3">
            <p className="text-sm font-medium">Novo grupo</p>
            <div className="grid grid-cols-[1fr_auto_auto_auto] items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="new-group-name">Nome</Label>
                <Input
                  id="new-group-name"
                  value={groupForm.name}
                  onChange={(event) => setGroupForm({ ...groupForm, name: event.target.value })}
                  placeholder="Ex.: Adicionais"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-group-selection">Seleção</Label>
                <select
                  id="new-group-selection"
                  value={groupForm.selection}
                  onChange={(event) => setGroupForm({ ...groupForm, selection: event.target.value })}
                  className="rounded-md border bg-card px-3 py-2 text-sm"
                >
                  <option value="SINGLE">Única</option>
                  <option value="MULTIPLE">Múltipla</option>
                </select>
              </div>
              <label className="flex h-10 items-center gap-1 pb-0 text-sm">
                <input
                  type="checkbox"
                  checked={groupForm.required}
                  onChange={(event) => setGroupForm({ ...groupForm, required: event.target.checked })}
                />
                Obrigatório
              </label>
              <Button
                size="sm"
                disabled={!groupForm.name.trim() || mutations.createGroup.isPending}
                onClick={() =>
                  run(async () => {
                    if (!groupForm.name.trim()) return;
                    await mutations.createGroup.mutateAsync({
                      productId: props.product.id,
                      input: {
                        name: groupForm.name.trim(),
                        selection: groupForm.selection,
                        required: groupForm.required,
                        minSelect: groupForm.required ? 1 : 0,
                      },
                    });
                    setGroupForm({ name: '', selection: 'SINGLE', required: false });
                  })
                }
              >
                <Plus className="mr-1 h-4 w-4" /> Criar
              </Button>
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end">
            <Button variant="outline" onClick={props.onClose}>
              Fechar
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function GroupEditor(props: {
  group: OptionGroupDto;
  optionForm: { name: string; extraPrice: string };
  setOptionForm: (next: { name: string; extraPrice: string }) => void;
  error: string | null;
  busy: boolean;
  onToggleActive: (active: boolean) => void;
  onRemoveGroup: () => void;
  onAddOption: () => void;
  onRemoveOption: (optionId: string) => void;
  onSetDefault: (optionId: string) => void;
}) {
  const group = props.group;
  const limits =
    group.selection === 'SINGLE'
      ? '1 opção'
      : group.maxSelect !== null
        ? `${group.minSelect}–${group.maxSelect} opções`
        : group.minSelect > 0
          ? `mín. ${group.minSelect}`
          : 'sem limite';

  return (
    <div className={`space-y-2 rounded-md border p-3 ${group.active ? '' : 'opacity-50'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <ListPlus className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">{group.name}</span>
        <Badge variant="outline">{group.selection === 'SINGLE' ? 'Única' : 'Múltipla'}</Badge>
        {group.required && (
          <Badge variant="outline" className="bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">
            Obrigatório
          </Badge>
        )}
        <Badge variant="secondary">{limits}</Badge>
        <span className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => props.onToggleActive(!group.active)}>
            {group.active ? 'Desativar' : 'Ativar'}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="text-destructive"
            aria-label="Remover grupo"
            onClick={props.onRemoveGroup}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </span>
      </div>

      <ul className="divide-y rounded-md border">
        {group.options.map((option) => (
          <li key={option.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="flex-1 truncate">{option.name}</span>
            {option.extraPrice > 0 && (
              <span className="tabular-nums text-muted-foreground">+{formatKz(option.extraPrice)}</span>
            )}
            {!option.isDefault && group.selection === 'SINGLE' && (
              <Button size="sm" variant="ghost" onClick={() => props.onSetDefault(option.id)}>
                Tornar padrão
              </Button>
            )}
            {option.isDefault && <Badge variant="secondary">Padrão</Badge>}
            <Button
              size="icon"
              variant="ghost"
              className="text-destructive"
              aria-label="Remover opção"
              onClick={() => props.onRemoveOption(option.id)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
        {group.options.length === 0 && (
          <li className="px-3 py-2 text-sm text-muted-foreground">Sem opções ainda.</li>
        )}
      </ul>

      <div className="flex items-end gap-2">
        <Input
          value={props.optionForm.name}
          onChange={(event) => props.setOptionForm({ ...props.optionForm, name: event.target.value })}
          placeholder="Nova opção..."
          className="h-8 flex-1 text-sm"
        />
        <Input
          type="number"
          min={0}
          value={props.optionForm.extraPrice}
          onChange={(event) => props.setOptionForm({ ...props.optionForm, extraPrice: event.target.value })}
          placeholder="Preço +"
          className="h-8 w-28 text-sm"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!props.optionForm.name.trim() || props.busy}
          onClick={props.onAddOption}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {props.error && <p className="text-sm text-destructive">{props.error}</p>}
    </div>
  );
}
