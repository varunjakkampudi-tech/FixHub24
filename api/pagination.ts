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
  totalOverride?: number,
): { items: Array<Omit<T, "total_count">>; pagination: Pagination & { total: number } } {
  const first = rows[0] as (T & { total_count?: number | string }) | undefined;
  // An empty page at offset 0 means total 0. An empty page beyond the end
  // carries no window count, so callers must supply totalOverride (see
  // pageTotal); falling back to offset would invent rows that do not exist.
  const total =
    totalOverride !== undefined
      ? totalOverride
      : first?.total_count !== undefined
        ? Number(first.total_count)
        : 0;
  const items = rows.map((row) => {
    const { total_count: _totalCount, ...item } = row as T & { total_count?: unknown };
    return item as Omit<T, "total_count">;
  });
  return { items, pagination: { ...pagination, total } };
}

type CountClient = {
  query: (sql: string, values?: unknown[]) => Promise<{ rows: Array<{ total: number | string }> }>;
};

/**
 * Resolve the true total for a list page. Non-empty pages and empty first
 * pages need no extra query (the COUNT(*) OVER() window / zero rows settle
 * it). Only an empty page at offset > 0 — where the window count is absent
 * because OFFSET skipped every row — runs the caller's count query, which
 * must repeat the list query's filter exactly (without LIMIT/OFFSET) and
 * select a single `total` column.
 */
export async function pageTotal(
  client: CountClient,
  rows: readonly unknown[],
  pagination: Pagination,
  countSql: string,
  countParams: unknown[],
): Promise<number | undefined> {
  if (rows.length > 0 || pagination.offset === 0) return undefined;
  const counted = await client.query(countSql, countParams);
  const total = Number(counted.rows[0]?.total ?? 0);
  return Number.isFinite(total) && total >= 0 ? total : 0;
}
