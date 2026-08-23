'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCategory,
  createOptionGroup,
  createProduct,
  createProductOption,
  deleteCategory,
  deleteOptionGroup,
  deleteProduct,
  deleteProductOption,
  fetchCategories,
  fetchOptionGroups,
  fetchProducts,
  fetchRecipe,
  saveRecipe,
  updateOptionGroup,
  updateProduct,
  updateProductOption,
} from '@/lib/api-products';

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: fetchCategories });
}

export function useProducts(params: {
  page?: number;
  search?: string;
  categoryId?: string;
}) {
  const { page = 1, search, categoryId } = params;
  return useQuery({
    queryKey: ['products', { page, search, categoryId }],
    queryFn: () => fetchProducts({ page, search, categoryId }),
  });
}

export function useRecipe(productId: string | null) {
  return useQuery({
    queryKey: ['recipe', productId],
    queryFn: () => fetchRecipe(productId!),
    enabled: !!productId,
  });
}

export function useOptionGroups(productId: string | null) {
  return useQuery({
    queryKey: ['option-groups', productId],
    queryFn: () => fetchOptionGroups(productId!),
    enabled: !!productId,
  });
}

export function useOptionMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['option-groups'] });
    void queryClient.invalidateQueries({ queryKey: ['public-menu'] });
  };

  const createGroup = useMutation({
    mutationFn: ({ productId, input }: { productId: string; input: Record<string, unknown> }) =>
      createOptionGroup(productId, input as { name: string }),
    onSuccess: invalidate,
  });
  const updateGroup = useMutation({
    mutationFn: ({ groupId, input }: { groupId: string; input: Record<string, unknown> }) =>
      updateOptionGroup(groupId, input),
    onSuccess: invalidate,
  });
  const removeGroup = useMutation({
    mutationFn: (groupId: string) => deleteOptionGroup(groupId),
    onSuccess: invalidate,
  });
  const createOption = useMutation({
    mutationFn: ({ groupId, input }: { groupId: string; input: Record<string, unknown> }) =>
      createProductOption(groupId, input as { name: string }),
    onSuccess: invalidate,
  });
  const updateOption = useMutation({
    mutationFn: ({ optionId, input }: { optionId: string; input: Record<string, unknown> }) =>
      updateProductOption(optionId, input),
    onSuccess: invalidate,
  });
  const removeOption = useMutation({
    mutationFn: (optionId: string) => deleteProductOption(optionId),
    onSuccess: invalidate,
  });

  return { createGroup, updateGroup, removeGroup, createOption, updateOption, removeOption };
}

export function useProductMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['products'] });
    void queryClient.invalidateQueries({ queryKey: ['categories'] });
    void queryClient.invalidateQueries({ queryKey: ['pos'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createCategoryMutation = useMutation({
    mutationFn: createCategory,
    onSuccess: invalidate,
  });
  const removeCategory = useMutation({
    mutationFn: deleteCategory,
    onSuccess: invalidate,
  });
  const create = useMutation({ mutationFn: createProduct, onSuccess: invalidate });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Record<string, unknown> }) =>
      updateProduct(id, input),
    onSuccess: invalidate,
  });
  const remove = useMutation({ mutationFn: deleteProduct, onSuccess: invalidate });
  const save = useMutation({
    mutationFn: ({
      productId,
      input,
    }: {
      productId: string;
      input: { name: string; items: { ingredientId: string; qty: number }[] };
    }) => saveRecipe(productId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recipe'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  return { createCategoryMutation, removeCategory, create, update, remove, save };
}
