import type { Request } from "express";
import { z } from "zod";

const paginationInput = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .passthrough();

export type Pagination = { limit: number; offset: number };

/** Parse ?limit=&offset= with hard bounds; returns null on invalid input. */
export function parsePagination(request: Request): Pagination | null {
  const parsed = paginationInput.safeParse(request.query);
  return parsed.success ? { limit: parsed.data.limit, offset: parsed.data.offset } : null;
}

/**
 * Strip the COUNT(*) OVER() helper column list queries select as total_count
 * and build the additive pagination envelope. Older clients reading only
 * `items` keep working.
 */
export function paginated<T extends Record<string, unknown>>(
  rows: T[],
  pagination: Pagination,
): { items: Array<Omit<T, "total_count">>; pagination: Pagination & { total: number } } {
  const first = rows[0] as (T & { total_count?: number | string }) | undefined;
  const total =
    first?.total_count !== undefined ? Number(first.total_count) : pagination.offset + rows.length;
  const items = rows.map((row) => {
    const { total_count: _totalCount, ...item } = row as T & { total_count?: unknown };
    return item as Omit<T, "total_count">;
  });
  return { items, pagination: { ...pagination, total } };
}
