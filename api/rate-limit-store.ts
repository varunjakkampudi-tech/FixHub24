import { createHash } from "node:crypto";
import type { ClientRateLimitInfo, Options, Store } from "express-rate-limit";
import type { Pool } from "pg";

/**
 * PostgreSQL-backed express-rate-limit store, shared by every API
 * instance that uses the same database. The default MemoryStore is
 * per-process: a restart resets every counter and N instances multiply
 * every limit by N, which weakens the auth-code/verify abuse controls
 * exactly when they matter. Counters live in `rate_limit_counter`
 * (migration 021) and are incremented with one atomic upsert, so
 * concurrent instances cannot lose or double-count a hit.
 *
 * Privacy: the raw limiter key (client IP, IP+email-hash, subject id)
 * is never stored. Only its SHA-256 digest is persisted, scoped by a
 * per-limiter bucket name, and rows expire with their window.
 *
 * Failure behaviour is fail-closed: if the database cannot record the
 * hit, increment() rejects and express-rate-limit forwards the error,
 * so the request is refused with the standard 500 envelope instead of
 * silently bypassing the limit. The health/readiness limiter
 * deliberately does NOT use this store: readiness must still answer
 * 503 during a database outage, not fail inside the limiter.
 */
export class PostgresRateLimitStore implements Store {
  /** Keys counted here affect every instance sharing the database. */
  readonly localKeys = false;
  readonly prefix: string;
  private windowMs = 60_000;

  constructor(
    private readonly pool: Pick<Pool, "connect">,
    bucket: string,
  ) {
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(bucket))
      throw new Error(`Invalid rate-limit bucket name: ${bucket}`);
    this.prefix = bucket;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private keyHash(key: string): string {
    return createHash("sha256").update(key).digest("hex");
  }

  private async query<T extends Record<string, unknown>>(
    sql: string,
    values: unknown[],
  ): Promise<{ rows: T[] }> {
    const client = await this.pool.connect();
    try {
      return await client.query<T>(sql, values as never[]);
    } finally {
      client.release();
    }
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const { rows } = await this.query<{ hits: number; reset_at: Date | string }>(
      `INSERT INTO rate_limit_counter (bucket, key_hash, hits, reset_at)
       VALUES ($1, $2, 1, clock_timestamp() + ($3::bigint * interval '1 millisecond'))
       ON CONFLICT (bucket, key_hash) DO UPDATE SET
         hits = CASE WHEN rate_limit_counter.reset_at <= clock_timestamp()
                     THEN 1 ELSE rate_limit_counter.hits + 1 END,
         reset_at = CASE WHEN rate_limit_counter.reset_at <= clock_timestamp()
                         THEN clock_timestamp() + ($3::bigint * interval '1 millisecond')
                         ELSE rate_limit_counter.reset_at END
       RETURNING hits, reset_at`,
      [this.prefix, this.keyHash(key), this.windowMs],
    );
    const row = rows[0];
    if (!row) throw new Error("Rate-limit counter upsert returned no row");
    if (row.hits === 1) {
      // A fresh window just opened for this key: opportunistically drop
      // this bucket's expired rows so the table cannot grow unbounded.
      // Best-effort only — cleanup failure must not fail the request
      // whose hit was already recorded.
      await this.query(
        "DELETE FROM rate_limit_counter WHERE bucket = $1 AND reset_at <= clock_timestamp()",
        [this.prefix],
      ).catch(() => undefined);
    }
    return { totalHits: row.hits, resetTime: new Date(row.reset_at) };
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const { rows } = await this.query<{ hits: number; reset_at: Date | string }>(
      `SELECT hits, reset_at FROM rate_limit_counter
        WHERE bucket = $1 AND key_hash = $2 AND reset_at > clock_timestamp()`,
      [this.prefix, this.keyHash(key)],
    );
    const row = rows[0];
    return row ? { totalHits: row.hits, resetTime: new Date(row.reset_at) } : undefined;
  }

  async decrement(key: string): Promise<void> {
    await this.query(
      `UPDATE rate_limit_counter SET hits = GREATEST(hits - 1, 0)
        WHERE bucket = $1 AND key_hash = $2 AND reset_at > clock_timestamp()`,
      [this.prefix, this.keyHash(key)],
    );
  }

  async resetKey(key: string): Promise<void> {
    await this.query("DELETE FROM rate_limit_counter WHERE bucket = $1 AND key_hash = $2", [
      this.prefix,
      this.keyHash(key),
    ]);
  }

  async resetAll(): Promise<void> {
    await this.query("DELETE FROM rate_limit_counter WHERE bucket = $1", [this.prefix]);
  }
}
