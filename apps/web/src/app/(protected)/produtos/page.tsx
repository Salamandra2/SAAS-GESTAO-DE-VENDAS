'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ListPlus, Pencil, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/lib/auth-store';
import { formatKz } from '@/lib/format';
import {
  useCategories,
  useProductMutations,
  useProducts,
  useRecipe,
} from '@/hooks/use-products';
import { useInventoryItems } from '@/hooks/use-inventory';
import type { ProductListItem } from '@/lib/api-products';
import { OptionsModal } from './options-modal';

interface ProductFormState {
  id?: string;
  name: string;
  categoryId: string;
  price: string;
  promoPrice: string;
  sku: string;
  description: string;
  active: boolean;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  categoryId: '',
  price: '',
  promoPrice: '',
  sku: '',
  description: '',
  active: true,
};

export default function ProdutosPage() {
  const permissions = useAuthStore((s) => s.user?.role.permissions ?? []);
  const can = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
  const manage = can('products.manage');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [recipeTarget, setRecipeTarget] = useState<ProductListItem | null>(null);
  const [optionsTarget, setOptionsTarget] = useState<ProductListItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const categoriesQuery = useCategories();
  const productsQuery = useProducts({ page, search });
  const mutations = useProductMutations();

  const products = productsQuery.data?.data ?? [];
  const meta = productsQuery.data?.meta;

  function submitSearch() {
    setPage(1);
    setSearch(searchInput.trim());
  }

  async function handleSaveProduct() {
    setError(null);
    if (!form.name.trim() || !form.price) return;
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      price: Number(form.price),
      active: form.active,
      categoryId: form.categoryId || null,
      ...(form.promoPrice !== '' ? { promoPrice: Number(form.promoPrice) } : {}),
      ...(form.sku.trim() ? { sku: form.sku.trim() } : {}),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
    };
    try {
      if (form.id) {
        await mutations.update.mutateAsync({
          id: form.id,
          input: payload as Partial<ProductListItem> & Record<string, unknown>,
        });
      } else {
        await mutations.create.mutateAsync(payload as { price: number });
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao guardar produto.');
    }
  }

  async function handleDelete(product: ProductListItem) {
    setError(null);
    try {
      await mutations.remove.mutateAsync(product.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao remover produto.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome ou SKU..."
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && submitSearch()}
            className="pl-9"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(event) => {
            setCategoryFilter(event.target.value);
            setPage(1);
          }}
          className="rounded-md border bg-card px-3 py-2 text-sm"
          aria-label="Filtrar categoria"
        >
          <option value="">Todas as categorias</option>
          {(categoriesQuery.data ?? []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.name} ({category.productsCount})
            </option>
          ))}
        </select>
        {meta && <span className="text-sm text-muted-foreground">{meta.total} produtos</span>}
        {manage && (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => {
              setForm(EMPTY_FORM);
              setShowForm(true);
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> Novo produto
          </Button>
        )}
      </div>

      {productsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar produtos...</p>
      ) : products.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Nenhum produto encontrado.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3 text-right">Preço</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {products
                .filter((product) =>
                  categoryFilter ? product.category?.id === categoryFilter : true,
                )
                .map((product) => (
                  <tr key={product.id} className="hover:bg-accent/40">
                    <td className="px-4 py-3">
                      <p className="font-medium">{product.name}</p>
                      {product.sku && (
                        <p className="text-xs text-muted-foreground">SKU {product.sku}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {product.category?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {product.promoPrice !== null ? (
                        <>
                          <span className="font-semibold">{formatKz(product.promoPrice)}</span>{' '}
                          <span className="text-xs line-through text-muted-foreground">
                            {formatKz(product.price)}
                          </span>
                        </>
                      ) : (
                        <span className="font-semibold">{formatKz(product.price)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {product.active ? (
                        <Badge variant="outline" className="bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                          Ativo
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                          Inativo
                        </Badge>
                      )}
                      {product.recipeItemsCount > 0 && (
                        <Badge variant="outline" className="ml-1">
                          <UtensilsCrossed className="mr-1 h-3 w-3" />
                          {product.recipeItemsCount}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {manage && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setOptionsTarget(product)}
                            >
                              <ListPlus className="mr-1 h-4 w-4" />
                              Opções
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setRecipeTarget(product)}
                            >
                              Receita
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Editar"
                              onClick={() => {
                                setForm({
                                  id: product.id,
                                  name: product.name,
                                  categoryId: product.category?.id ?? '',
                                  price: String(product.price),
                                  promoPrice: product.promoPrice !== null ? String(product.promoPrice) : '',
                                  sku: product.sku ?? '',
                                  description: product.description ?? '',
                                  active: product.active,
                                });
                                setShowForm(true);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-destructive"
                              aria-label="Remover"
                              onClick={() => handleDelete(product)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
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

      {showForm && (
        <ProductFormModal
          form={form}
          setForm={setForm}
          error={error}
          pending={mutations.create.isPending || mutations.update.isPending}
          categories={categoriesQuery.data ?? []}
          canManageCategories={manage}
          onClose={() => setShowForm(false)}
          onSave={handleSaveProduct}
          onCreateCategory={async (name: string) => {
            try {
              const created = await mutations.createCategoryMutation.mutateAsync({ name });
              setForm((current) => ({ ...current, categoryId: created.id }));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Falha ao criar categoria.');
            }
          }}
          onRemoveCategory={async (id: string) => {
            try {
              await mutations.removeCategory.mutateAsync(id);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Falha ao remover categoria.');
            }
          }}
        />
      )}

      {recipeTarget && (
        <RecipeModal product={recipeTarget} onClose={() => setRecipeTarget(null)} />
      )}

      {optionsTarget && (
        <OptionsModal
          product={{ id: optionsTarget.id, name: optionsTarget.name }}
          onClose={() => setOptionsTarget(null)}
        />
      )}
    </div>
  );
}

function ProductFormModal(props: {
  form: ProductFormState;
  setForm: React.Dispatch<React.SetStateAction<ProductFormState>>;
  error: string | null;
  pending: boolean;
  categories: { id: string; name: string; productsCount: number }[];
  canManageCategories: boolean;
  onClose: () => void;
  onSave: () => void;
  onCreateCategory: (name: string) => Promise<void>;
  onRemoveCategory: (id: string) => Promise<void>;
}) {
  const [newCategory, setNewCategory] = useState('');
  const { form, setForm } = props;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
      <Card className="max-h-[90vh] w-full max-w-lg overflow-y-auto">
        <CardHeader>
          <CardTitle>{form.id ? 'Editar produto' : 'Novo produto'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="product-name">Nome *</Label>
            <Input
              id="product-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="product-category">Categoria</Label>
            <div className="flex gap-2">
              <select
                id="product-category"
                value={form.categoryId}
                onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
                className="w-full rounded-md border bg-card px-3 py-2 text-sm"
              >
                <option value="">Sem categoria</option>
                {props.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              {props.canManageCategories && form.categoryId && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label="Remover categoria"
                  onClick={() => props.onRemoveCategory(form.categoryId)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
            {props.canManageCategories && (
              <div className="flex gap-2 pt-1">
                <Input
                  value={newCategory}
                  onChange={(event) => setNewCategory(event.target.value)}
                  placeholder="Nova categoria..."
                  className="h-8 text-sm"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!newCategory.trim()}
                  onClick={async () => {
                    await props.onCreateCategory(newCategory.trim());
                    setNewCategory('');
                  }}
                >
                  Criar
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="product-price">Preço *</Label>
              <Input
                id="product-price"
                type="number"
                min={0}
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-promo">Preço promocional</Label>
              <Input
                id="product-promo"
                type="number"
                min={0}
                value={form.promoPrice}
                onChange={(event) => setForm({ ...form, promoPrice: event.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="product-sku">SKU</Label>
              <Input
                id="product-sku"
                value={form.sku}
                onChange={(event) => setForm({ ...form, sku: event.target.value })}
              />
            </div>
            <div className="flex items-end space-x-2 pb-1">
              <input
                id="product-active"
                type="checkbox"
                checked={form.active}
                onChange={(event) => setForm({ ...form, active: event.target.checked })}
              />
              <Label htmlFor="product-active" className="mb-0">
                Ativo
              </Label>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="product-description">Descrição</Label>
            <Input
              id="product-description"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>

          {props.error && <p className="text-sm text-destructive">{props.error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={props.onClose}>
              Cancelar
            </Button>
            <Button disabled={!form.name.trim() || !form.price || props.pending} onClick={props.onSave}>
              Guardar
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function RecipeModal(props: { product: ProductListItem; onClose: () => void }) {
  const recipeQuery = useRecipe(props.product.id);
  const ingredientsQuery = useInventoryItems({ page: 1, kind: 'INGREDIENT' });
  const mutations = useProductMutations();

  const [items, setItems] = useState<{ ingredientId: string; qty: string }[]>([]);
  const [newIngredient, setNewIngredient] = useState('');
  const [newQty, setNewQty] = useState('');
  const [error, setError] = useState<string | null>(null);

  const ingredients = ingredientsQuery.data?.data ?? [];
  const recipeItems = recipeQuery.data?.items;

  useEffect(() => {
    if (recipeItems) {
      setItems(
        recipeItems.map((item) => ({ ingredientId: item.ingredientId, qty: String(item.qty) })),
      );
    }
  }, [recipeItems]);

  const costMap = useMemo(() => {
    const map = new Map<string, { name: string; unit: string; unitCost: number | null }>();
    for (const item of recipeQuery.data?.items ?? []) {
      map.set(item.ingredientId, {
        name: item.ingredientName,
        unit: item.unit,
        unitCost: item.unitCost,
      });
    }
    for (const ingredient of ingredients) {
      if (!map.has(ingredient.id)) {
        map.set(ingredient.id, { name: ingredient.name, unit: ingredient.unit, unitCost: ingredient.unitCost });
      }
    }
    return map;
  }, [recipeQuery.data, ingredients]);

  const totalCost =
    Math.round(
      items.reduce((sum, item) => {
        const info = costMap.get(item.ingredientId);
        const qty = Number(item.qty);
        if (!info || !Number.isFinite(qty) || info.unitCost === null) return sum;
        return sum + qty * info.unitCost;
      }, 0) * 100,
    ) / 100;

  const marginPct =
    totalCost > 0
      ? Math.round((((props.product.promoPrice ?? props.product.price) - totalCost) /
          (props.product.promoPrice ?? props.product.price)) *
          100)
      : null;

  async function handleSave() {
    setError(null);
    try {
      await mutations.save.mutateAsync({
        productId: props.product.id,
        input: {
          name: 'Padrão',
          items: items
            .filter((item) => item.ingredientId && Number(item.qty) > 0)
            .map((item) => ({ ingredientId: item.ingredientId, qty: Number(item.qty) })),
        },
      });
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao guardar receita.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
      <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto">
        <CardHeader>
          <CardTitle>Ficha técnica — {props.product.name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {ingredients.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nenhum insumo do tipo INGREDIENTE cadastrado. Cadastre no Estoque primeiro.
            </p>
          )}

          <ul className="space-y-2">
            {items.map((item, index) => {
              const info = costMap.get(item.ingredientId);
              const lineCost =
                info && info.unitCost !== null && Number(item.qty) > 0
                  ? Math.round(Number(item.qty) * info.unitCost * 100) / 100
                  : null;
              return (
                <li key={`${item.ingredientId}-${index}`} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {info?.name ?? '?'}
                    {info && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({info.unit}
                        {info.unitCost !== null ? ` · ${formatKz(info.unitCost)}/${info.unit}` : ' · sem custo'})
                      </span>
                    )}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step="0.001"
                    value={item.qty}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((row, i) => (i === index ? { ...row, qty: event.target.value } : row)),
                      )
                    }
                    className="w-24"
                  />
                  <span className="w-24 text-right tabular-nums">{lineCost !== null ? formatKz(lineCost) : '—'}</span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-destructive"
                    aria-label="Remover ingrediente"
                    onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              );
            })}
          </ul>

          <div className="flex items-end gap-2 rounded-md border border-dashed p-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor="recipe-ingredient">Ingrediente</Label>
              <select
                id="recipe-ingredient"
                value={newIngredient}
                onChange={(event) => setNewIngredient(event.target.value)}
                className="w-full rounded-md border bg-card px-3 py-2 text-sm"
              >
                <option value="">Selecionar...</option>
                {ingredients
                  .filter((ingredient) => !items.some((item) => item.ingredientId === ingredient.id))
                  .map((ingredient) => (
                    <option key={ingredient.id} value={ingredient.id}>
                      {ingredient.name} ({ingredient.unit})
                    </option>
                  ))}
              </select>
            </div>
            <div className="w-24 space-y-1">
              <Label htmlFor="recipe-qty">Qtd</Label>
              <Input
                id="recipe-qty"
                type="number"
                min={0}
                step="0.001"
                value={newQty}
                onChange={(event) => setNewQty(event.target.value)}
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!newIngredient || !(Number(newQty) > 0)}
              onClick={() => {
                setItems((current) => [...current, { ingredientId: newIngredient, qty: newQty }]);
                setNewIngredient('');
                setNewQty('');
              }}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex justify-between border-t pt-2 text-sm">
            <span>
              Custo total: <strong>{formatKz(totalCost)}</strong>
            </span>
            {marginPct !== null && (
              <span>
                Margem: <strong>{marginPct}%</strong>
              </span>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={props.onClose}>
              Fechar
            </Button>
            <Button disabled={mutations.save.isPending} onClick={handleSave}>
              Guardar receita
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
