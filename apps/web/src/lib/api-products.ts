'use client';

import { api } from './api-client';

export interface CategoryItem {
  id: string;
  name: string;
  position: number;
  active: boolean;
  productsCount: number;
}

export interface ProductListItem {
  id: string;
  type: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  promoPrice: number | null;
  sku: string | null;
  prepTimeMin: number | null;
  trackStock: boolean;
  active: boolean;
  available: boolean;
  category: { id: string; name: string } | null;
  recipeItemsCount: number;
}

export interface PaginatedProducts {
  data: ProductListItem[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

export interface ProductDetail {
  id: string;
  type: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  promoPrice: number | null;
  sku: string | null;
  prepTimeMin: number | null;
  trackStock: boolean;
  active: boolean;
  available: boolean;
  categoryId: string | null;
}

export interface RecipeData {
  productId: string;
  recipe: { id: string; name: string } | null;
  items: {
    id: string;
    ingredientId: string;
    ingredientName: string;
    unit: string;
    unitCost: number | null;
    qty: number;
    lineCost: number | null;
  }[];
  totalCost: number;
}

export function fetchCategories(): Promise<CategoryItem[]> {
  return api<CategoryItem[]>('/products/categories');
}

export function createCategory(input: { name: string; position?: number }): Promise<CategoryItem> {
  return api('/products/categories', { method: 'POST', body: JSON.stringify(input) });
}

export function deleteCategory(id: string): Promise<{ id: string; deleted: boolean }> {
  return api(`/products/categories/${id}`, { method: 'DELETE' });
}

export function fetchProducts(params: {
  page?: number;
  search?: string;
  categoryId?: string;
  active?: boolean;
}): Promise<PaginatedProducts> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.search) search.set('search', params.search);
  if (params.categoryId) search.set('categoryId', params.categoryId);
  if (params.active !== undefined) search.set('active', String(params.active));
  return api<PaginatedProducts>(`/products?${search.toString()}`);
}

export function createProduct(
  input: Partial<ProductDetail> & { price: number },
): Promise<ProductDetail> {
  return api('/products', { method: 'POST', body: JSON.stringify(input) });
}

export function updateProduct(
  id: string,
  input: Partial<ProductDetail>,
): Promise<ProductDetail> {
  return api(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteProduct(id: string): Promise<{ id: string; deleted: boolean }> {
  return api(`/products/${id}`, { method: 'DELETE' });
}

export function fetchRecipe(productId: string): Promise<RecipeData> {
  return api<RecipeData>(`/products/${productId}/recipe`);
}

export function saveRecipe(
  productId: string,
  input: { name: string; items: { ingredientId: string; qty: number }[] },
): Promise<RecipeData> {
  return api(`/products/${productId}/recipe`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export interface ProductOptionDto {
  id: string;
  name: string;
  extraPrice: number;
  isDefault: boolean;
  position: number;
  active: boolean;
}

export interface OptionGroupDto {
  id: string;
  name: string;
  selection: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  minSelect: number;
  maxSelect: number | null;
  position: number;
  active: boolean;
  options: ProductOptionDto[];
}

export function fetchOptionGroups(productId: string): Promise<OptionGroupDto[]> {
  return api<OptionGroupDto[]>(`/products/${productId}/options`);
}

export function createOptionGroup(
  productId: string,
  input: Partial<Omit<OptionGroupDto, 'id' | 'options'>> & { name: string },
): Promise<{ id: string }> {
  return api(`/products/${productId}/options/groups`, { method: 'POST', body: JSON.stringify(input) });
}

export function updateOptionGroup(
  groupId: string,
  input: Record<string, unknown>,
): Promise<{ id: string }> {
  return api(`/products/options/groups/${groupId}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteOptionGroup(groupId: string): Promise<{ ok: boolean }> {
  return api(`/products/options/groups/${groupId}`, { method: 'DELETE' });
}

export function createProductOption(
  groupId: string,
  input: { name: string; extraPrice?: number; isDefault?: boolean; position?: number },
): Promise<{ id: string }> {
  return api(`/products/options/groups/${groupId}/options`, { method: 'POST', body: JSON.stringify(input) });
}

export function updateProductOption(
  optionId: string,
  input: Record<string, unknown>,
): Promise<{ id: string }> {
  return api(`/products/options/${optionId}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteProductOption(optionId: string): Promise<{ ok: boolean }> {
  return api(`/products/options/${optionId}`, { method: 'DELETE' });
}
