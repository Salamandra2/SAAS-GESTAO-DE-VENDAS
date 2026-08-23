'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createTable,
  deleteTable,
  fetchTables,
  mergeTables,
  transferTable,
  updateTable,
} from '@/lib/api-tables';

const POLL = { refetchInterval: 5_000 };

export function useTables() {
  return useQuery({ queryKey: ['tables'], queryFn: fetchTables, ...POLL });
}

export function useTableMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['tables'] });
    void queryClient.invalidateQueries({ queryKey: ['orders'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const create = useMutation({
    mutationFn: createTable,
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: { name?: string; seats?: number; status?: string } }) =>
      updateTable(id, input),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: deleteTable,
    onSuccess: invalidate,
  });
  const transfer = useMutation({
    mutationFn: ({ id, targetTableId }: { id: string; targetTableId: string }) =>
      transferTable(id, targetTableId),
    onSuccess: invalidate,
  });
  const merge = useMutation({
    mutationFn: ({ id, sourceTableId }: { id: string; sourceTableId: string }) =>
      mergeTables(id, sourceTableId),
    onSuccess: invalidate,
  });

  return { create, update, remove, transfer, merge };
}
