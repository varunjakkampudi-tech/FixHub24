import { Pool, type PoolClient, type PoolConfig } from "pg";
import { z } from "zod";

import { optionalEnvironmentValue } from "./config.js";

const databaseUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "postgres:" || protocol === "postgresql:";
  }, "DATABASE_URL must use the postgres or postgresql protocol")
  .refine((value) => {
    // Query parameters in a pg connection string (sslmode, host, options,
    // application_name, ...) override the explicit pool config below, so a
    // pasted provider URL could silently downgrade TLS or redirect the
    // connection. Reject them all: TLS is DATABASE_SSL_MODE, the rest is
    // fixed in databaseConfigFromEnvironment.
    const parsed = new URL(value);
    return parsed.search === "" && parsed.hash === "";
  }, "DATABASE_URL must not contain query parameters or a fragment; use DATABASE_SSL_MODE for TLS");

const positiveInteger = (fallback: number, maximum: number) =>
  z.coerce.number().int().min(1).max(maximum).default(fallback);

export type DatabaseEnvironment = {
  DATABASE_URL?: string;
  NODE_ENV?: string;
  DATABASE_POOL_MAX?: string;
  DATABASE_SSL_MODE?: string;
};

export function databaseConfigFromEnvironment(environment: DatabaseEnvironment): PoolConfig | null {
  const databaseUrl = optionalEnvironmentValue(environment.DATABASE_URL);
  if (!databaseUrl) return null;

  const connectionString = databaseUrlSchema.parse(databaseUrl);
  const max = positiveInteger(10, 50).parse(
    optionalEnvironmentValue(environment.DATABASE_POOL_MAX) ?? "10",
  );
  const production = optionalEnvironmentValue(environment.NODE_ENV) === "production";
  const sslMode =
    optionalEnvironmentValue(environment.DATABASE_SSL_MODE) ?? (production ? "require" : "disable");
  if (!["require", "disable"].includes(sslMode))
    throw new Error('DATABASE_SSL_MODE must be "require" or "disable"');
  if (production && sslMode === "disable") {
    // Plaintext database traffic is only acceptable over loopback (for
    // example PostgreSQL on the same VPS); never across a network.
    const hostname = new URL(databaseUrl).hostname;
    if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname))
      throw new Error(
        "DATABASE_SSL_MODE=disable is only allowed in production for a loopback database host",
      );
  }

  return {
    connectionString,
    application_name: "fixhub24-api",
    max,
    connectionTimeoutMillis: 3_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 5_000,
    query_timeout: 7_000,
    idle_in_transaction_session_timeout: 10_000,
    ...(sslMode === "require" ? { ssl: { rejectUnauthorized: true } } : {}),
  };
}

export function createDatabasePool(
  environment: DatabaseEnvironment,
  onPoolError: (errorCode: string) => void = () => undefined,
): Pool | null {
  const config = databaseConfigFromEnvironment(environment);
  if (!config) return null;

  const pool = new Pool(config);
  pool.on("error", (error: NodeJS.ErrnoException) => {
    // Never log connection strings, server messages, or query data.
    onPoolError(typeof error.code === "string" ? error.code : "DATABASE_POOL_ERROR");
  });
  return pool;
}

export async function inTransaction<T>(
  pool: Pick<Pool, "connect">,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let transactionOpen = false;
  let released = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const result = await operation(client);
    await client.query("COMMIT");
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch {
        client.release(true);
        released = true;
        throw error;
      }
    }
    throw error;
  } finally {
    if (!released) client.release();
  }
}
