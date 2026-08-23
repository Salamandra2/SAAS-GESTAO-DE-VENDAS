'use client';

import { useState } from 'react';
import { MapPin, Phone, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz } from '@/lib/format';
import type { CustomerAddressDto, CustomerDetailDto } from '@/lib/api-customers';
import {
  useCustomerDetail,
  useCustomerMutations,
  useCustomers,
  useZoneMutations,
  useZones,
} from '@/hooks/use-customers';

export default function ClientesPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const can = (permission: string) => permissions.includes('*') || permissions.includes(permission);
  const canManage = can('customers.manage');

  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);

  const customersQuery = useCustomers(search);
  const zonesQuery = useZones();
  const customersMutation = useCustomerMutations();
  const zonesMutation = useZoneMutations();

  const [error, setError] = useState<string | null>(null);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '' });

  async function submitCustomer() {
    setError(null);
    try {
      await customersMutation.create.mutateAsync({
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });
      setShowNewCustomer(false);
      setForm({ name: '', phone: '', email: '', notes: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar cliente.');
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-52">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome ou telefone..."
              className="pl-9"
            />
          </div>
          {canManage && (
            <Button onClick={() => setShowNewCustomer(true)}>
              <UserPlus className="mr-2 h-4 w-4" />
              Novo cliente
            </Button>
          )}
        </div>

        {customersQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">A carregar clientes...</p>
        ) : (customersQuery.data?.data.length ?? 0) === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Nenhum cliente encontrado.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Telefone</th>
                  <th className="px-4 py-3 text-center">Pedidos</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(customersQuery.data?.data ?? []).map((customer) => (
                  <tr key={customer.id} className="hover:bg-accent/40">
                    <td className="px-4 py-3 font-medium">{customer.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{customer.phone}</td>
                    <td className="px-4 py-3 text-center">{customer.ordersCount}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" onClick={() => setDetailId(customer.id)}>
                          Ver
                        </Button>
                        {canManage && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={async () => {
                              if (!confirm(`Remover ${customer.name}?`)) return;
                              try {
                                await customersMutation.remove.mutateAsync(customer.id);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Falha ao remover.');
                              }
                            }}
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

        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      {can('delivery.manage') && (
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4" />
              Zonas de entrega
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(zonesQuery.data ?? []).map((zone) => (
              <ZoneRow key={zone.id} zone={zone} canManage onDelete={async () => {
                try {
                  await zonesMutation.remove.mutateAsync(zone.id);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Falha ao remover zona.');
                }
              }} onToggle={async () => {
                try {
                  await zonesMutation.update.mutateAsync({ id: zone.id, input: { active: !zone.active } });
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Falha ao atualizar zona.');
                }
              }} />
            ))}
            {(zonesQuery.data?.length ?? 0) === 0 && (
              <p className="text-sm text-muted-foreground">Nenhuma zona cadastrada.</p>
            )}
            <NewZoneForm onCreate={(input) => zonesMutation.create.mutateAsync(input)} />
          </CardContent>
        </Card>
      )}

      {showNewCustomer && (
        <Modal title="Novo cliente" onClose={() => setShowNewCustomer(false)}>
          <div className="space-y-3">
            <Field label="Nome *">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Telefone *">
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+244 9xx xxx xxx"
              />
            </Field>
            <Field label="Email">
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Notas">
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowNewCustomer(false)}>
                Cancelar
              </Button>
              <Button disabled={form.name.trim().length === 0 || form.phone.trim().length < 7} onClick={submitCustomer}>
                Guardar
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {detailId && <CustomerDetailModal customerId={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
}

function ZoneRow({
  zone,
  canManage,
  onDelete,
  onToggle,
}: {
  zone: { id: string; name: string; fee: number; etaMinutes: number | null; active: boolean };
  canManage: boolean;
  onDelete: () => void;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
      <div>
        <span className="font-medium">{zone.name}</span>
        <span className="ml-2 text-muted-foreground">{formatKz(zone.fee)}</span>
        {zone.etaMinutes != null && (
          <span className="ml-2 text-xs text-muted-foreground">~{zone.etaMinutes}min</span>
        )}
      </div>
      {canManage && (
        <div className="flex items-center gap-1">
          <Badge
            variant="outline"
            className={`cursor-pointer ${
              zone.active
                ? 'bg-green-100 text-green-800'
                : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
            }`}
            onClick={onToggle}
          >
            {zone.active ? 'Ativa' : 'Inativa'}
          </Badge>
          <button className="text-muted-foreground hover:text-destructive" onClick={onDelete} aria-label="Remover zona">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function NewZoneForm({ onCreate }: { onCreate: (input: { name: string; fee: number }) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [fee, setFee] = useState('');
  const [eta, setEta] = useState('');

  if (!open)
    return (
      <Button variant="outline" size="sm" className="w-full" onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        Adicionar zona
      </Button>
    );

  return (
    <div className="space-y-2 rounded-md border p-3">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da zona" />
      <Input value={fee} onChange={(e) => setFee(e.target.value)} placeholder="Taxa (Kz)" inputMode="numeric" />
      <Input value={eta} onChange={(e) => setEta(e.target.value)} placeholder="ETA minutos (opcional)" inputMode="numeric" />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={!name.trim() || !Number(fee)}
          onClick={async () => {
            await onCreate({ name: name.trim(), fee: Number(fee), ...(eta ? { etaMinutes: Number(eta) } : {}) });
            setOpen(false);
            setName('');
            setFee('');
            setEta('');
          }}
        >
          Criar
        </Button>
      </div>
    </div>
  );
}

function CustomerDetailModal({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const detailQuery = useCustomerDetail(customerId);
  const zones = useZones().data ?? [];
  const mutations = useCustomerMutations();
  const [addrError, setAddrError] = useState<string | null>(null);
  const [addrForm, setAddrForm] = useState({
    street: '',
    number: '',
    district: '',
    reference: '',
    deliveryZoneId: '',
    isDefault: false,
  });

  const detail = detailQuery.data as CustomerDetailDto | undefined;

  async function addAddress() {
    setAddrError(null);
    try {
      await mutations.addAddress.mutateAsync({
        customerId,
        street: addrForm.street.trim(),
        number: addrForm.number.trim() || undefined,
        district: addrForm.district.trim() || undefined,
        reference: addrForm.reference.trim() || undefined,
        deliveryZoneId: addrForm.deliveryZoneId || null,
        isDefault: addrForm.isDefault,
      });
      setAddrForm({ street: '', number: '', district: '', reference: '', deliveryZoneId: '', isDefault: false });
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : 'Falha ao adicionar endereço.');
    }
  }

  return (
    <Modal title={detail ? detail.name : 'Cliente'} onClose={onClose}>
      {!detail ? (
        <p className="text-sm text-muted-foreground">A carregar...</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Phone className="h-4 w-4" /> {detail.phone}
            </span>
            <Badge variant="outline">{detail.ordersCount} pedidos</Badge>
            {detail.email && <span>{detail.email}</span>}
          </div>

          <div className="space-y-2">
            <Label>Endereços</Label>
            {detail.addresses.map((address: CustomerAddressDto) => (
              <div key={address.id} className="rounded-md border px-3 py-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">
                    {[address.street, address.number].filter(Boolean).join(', ')}
                    {address.label ? ` (${address.label})` : ''}
                  </span>
                  <button
                    className="text-muted-foreground hover:text-destructive"
                    aria-label="Remover endereço"
                    onClick={async () => {
                      try {
                        await mutations.removeAddress.mutateAsync({ addressId: address.id, customerId });
                      } catch (err) {
                        setAddrError(err instanceof Error ? err.message : 'Falha ao remover.');
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  {address.district && <span>{address.district}</span>}
                  {address.reference && <span>Ref.: {address.reference}</span>}
                  {address.isDefault && <Badge variant="outline">Padrão</Badge>}
                </div>
              </div>
            ))}
            {detail.addresses.length === 0 && (
              <p className="text-sm text-muted-foreground">Sem endereços.</p>
            )}
          </div>

          <div className="space-y-2 rounded-md border p-3">
            <Label>Adicionar endereço</Label>
            <Input value={addrForm.street} onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })} placeholder="Rua *" />
            <div className="grid grid-cols-2 gap-2">
              <Input value={addrForm.number} onChange={(e) => setAddrForm({ ...addrForm, number: e.target.value })} placeholder="Número" />
              <Input value={addrForm.district} onChange={(e) => setAddrForm({ ...addrForm, district: e.target.value })} placeholder="Bairro" />
            </div>
            <Input value={addrForm.reference} onChange={(e) => setAddrForm({ ...addrForm, reference: e.target.value })} placeholder="Referência" />
            <select
              value={addrForm.deliveryZoneId}
              onChange={(e) => setAddrForm({ ...addrForm, deliveryZoneId: e.target.value })}
              className="w-full rounded-md border bg-card px-3 py-2 text-sm"
              aria-label="Zona de entrega"
            >
              <option value="">Sem zona</option>
              {zones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name} · {formatKz(zone.fee)}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={addrForm.isDefault}
                onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })}
              />
              Endereço padrão
            </label>
            <Button
              size="sm"
              className="w-full"
              disabled={!addrForm.street.trim() || mutations.addAddress.isPending}
              onClick={addAddress}
            >
              Adicionar endereço
            </Button>
            {addrError && <p className="text-sm text-destructive">{addrError}</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4" role="dialog">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">{children}</div>
        </CardContent>
      </Card>
      <button className="fixed inset-0 -z-10 cursor-default" onClick={onClose} aria-label="Fechar" />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
