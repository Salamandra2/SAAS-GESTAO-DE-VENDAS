export interface PaginationQuery {
  page: number;
  perPage: number;
}

export interface Paginated<T> {
  data: T[];
  meta: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
}

export function normalizePagination(page?: number, perPage?: number): PaginationQuery & { skip: number; take: number } {
  const safePage = Math.max(1, Math.trunc(page ?? 1));
  const safePerPage = Math.min(100, Math.max(1, Math.trunc(perPage ?? 20)));
  return { page: safePage, perPage: safePerPage, skip: (safePage - 1) * safePerPage, take: safePerPage };
}

export function buildPaginated<T>(items: T[], total: number, query: PaginationQuery): Paginated<T> {
  return {
    data: items,
    meta: {
      page: query.page,
      perPage: query.perPage,
      total,
      totalPages: Math.ceil(total / query.perPage),
    },
  };
}
