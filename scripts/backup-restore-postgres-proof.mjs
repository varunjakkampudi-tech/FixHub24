#!/usr/bin/env node
// Disposable loopback PostgreSQL logical-backup proof. Never accepts a DSN or existing cluster.
// Usage: node --import tsx scripts/backup-restore-postgres-proof.mjs --pg-bin <PostgreSQL bin>
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { Pool } from "pg";
import { applyMigrations } from "../api/migrations.ts";

const args = process.argv.slice(2);
assert.ok(
  args.length === 2 && args[0] === "--pg-bin",
  "Usage: node --import tsx scripts/backup-restore-postgres-proof.mjs --pg-bin <PostgreSQL bin>",
);
const executable = (command) =>
  path.join(path.resolve(args[1]), command + (process.platform === "win32" ? ".exe" : ""));
for (const name of ["initdb", "pg_ctl", "pg_dump", "pg_restore"]) await access(executable(name));

const prefix = "fixhub24-disposable-recovery-proof-";
const tempParent = await realpath(os.tmpdir());
const tempRoot = await mkdtemp(path.join(tempParent, prefix));
const cluster = path.join(tempRoot, "cluster");
const archive = path.join(tempRoot, "sample.dump");
const user = "fixhub24_recovery_proof";
const source = "synthetic_source";
const target = "synthetic_restored";
const host = "127.0.0.1";
const pools = [];
let startupAttempted = false;
let startupConfirmed = false;
let cleaningUp = false;
let activeDataTool;
let interrupted = false;
const interrupt = () => {
  interrupted = true;
  // Do not interrupt initdb or startup; let their bounded lifecycles settle first.
  if (!cleaningUp) activeDataTool?.kill();
};
process.on("SIGINT", interrupt);
process.on("SIGTERM", interrupt);

const cleanEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("PG")),
);
function run(name, arguments_, allowFailure = false) {
  if (!cleaningUp && interrupted) throw new Error("Disposable recovery proof interrupted");
  return new Promise((resolve, reject) => {
    const child = spawn(executable(name), arguments_, {
      windowsHide: true,
      env: cleanEnvironment,
      stdio: "ignore",
    });
    if (!cleaningUp && (name === "pg_dump" || name === "pg_restore")) activeDataTool = child;
    const timeout = setTimeout(() => child.kill(), 30_000);
    const finished = () => {
      clearTimeout(timeout);
      if (activeDataTool === child) activeDataTool = undefined;
    };
    child.once("error", (error) => {
      finished();
      reject(error);
    });
    child.once("close", (code) => {
      finished();
      if (code === 0 || allowFailure) resolve(code);
      else reject(new Error(`${name} failed (exit ${code})`));
    });
  });
}

async function reservePort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => socket.once("error", reject).listen(0, host, resolve));
  const { port } = socket.address();
  await new Promise((resolve, reject) =>
    socket.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function snapshot(pool) {
  return {
    migrations: (await pool.query("SELECT name, checksum FROM schema_migration ORDER BY name"))
      .rows,
    support: (
      await pool.query(
        "SELECT t.id, i.email_normalized, t.subject, t.description, t.status " +
          "FROM support_ticket t JOIN identity_subject i ON t.subject_id = i.id ORDER BY t.id",
      )
    ).rows,
  };
}

try {
  const port = await reservePort();
  await run("initdb", ["-D", cluster, "-U", user, "--auth=trust", "--no-locale", "-E", "UTF8"]);
  startupAttempted = true;
  await run("pg_ctl", [
    "-D",
    cluster,
    "-l",
    path.join(tempRoot, "postgres.log"),
    "-o",
    `-h ${host} -p ${port} -c max_connections=12 -c unix_socket_directories=`,
    "-w",
    "-t",
    "20",
    "start",
  ]);

  startupConfirmed = true;
  if (interrupted) throw new Error("Disposable recovery proof interrupted");

  const connect = (database) => {
    const pool = new Pool({
      host,
      port,
      user,
      database,
      ssl: false,
      max: 1,
      connectionTimeoutMillis: 3000,
      statement_timeout: 5000,
      application_name: "fixhub24-disposable-backup-proof",
    });
    pools.push(pool);
    return pool;
  };

  const admin = connect("postgres");
  const reportedCluster = (await admin.query("SHOW data_directory")).rows[0]?.data_directory;
  assert.equal(
    await realpath(reportedCluster),
    await realpath(cluster),
    "Refusing changes outside the designated temporary cluster",
  );
  await admin.query("CREATE DATABASE synthetic_source");
  await admin.query("CREATE DATABASE synthetic_restored");
  const original = connect(source);
  const restored = connect(target);
  const applied = await applyMigrations(original);
  assert.equal(applied.length, 8);
  const identityId = randomUUID();
  await original.query("INSERT INTO identity_subject (id, email_normalized) VALUES ($1, $2)", [
    identityId,
    "fictional-recovery@example.invalid",
  ]);
  await original.query(
    "INSERT INTO support_ticket (id, subject_id, subject, description, idempotency_key, request_hash) " +
      "VALUES ($1, $2, $3, $4, $5, $6)",
    [
      randomUUID(),
      identityId,
      "Synthetic ticket",
      "Disposable recovery fixture only.",
      "synthetic-recovery-ticket",
      Buffer.alloc(32, 1),
    ],
  );

  const expected = await snapshot(original);
  assert.equal(expected.support.length, 1);
  const beforeRestore = await restored.query(
    "SELECT to_regclass('public.schema_migration') AS ledger",
  );
  assert.equal(beforeRestore.rows[0]?.ledger, null);
  const cli = ["--host", host, "--port", String(port), "--username", user, "--no-password"];
  await run("pg_dump", [
    ...cli,
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--file",
    archive,
    "--dbname",
    source,
  ]);
  const verifiedArchive = await realpath(archive);
  assert.equal(
    path.dirname(verifiedArchive),
    tempRoot,
    "Refusing to read or restore from outside the allocated disposable directory",
  );
  const archiveBytes = await readFile(verifiedArchive);
  assert.ok(archiveBytes.length > 0);
  const archiveSha256 = createHash("sha256").update(archiveBytes).digest("hex");

  const restoreStart = performance.now();
  await run("pg_restore", [
    ...cli,
    "--exit-on-error",
    "--single-transaction",
    "--no-owner",
    "--no-privileges",
    "--dbname",
    target,
    verifiedArchive,
  ]);
  const restoreElapsedMs = Math.round(performance.now() - restoreStart);
  assert.deepEqual(await snapshot(restored), expected);
  assert.deepEqual(await applyMigrations(restored), []);
  await assert.rejects(
    restored.query(
      "INSERT INTO support_ticket (id, subject_id, subject, description, idempotency_key, request_hash) " +
        "VALUES ($1, $2, $3, $4, $5, $6)",
      [
        randomUUID(),
        randomUUID(),
        "Synthetic ticket",
        "Missing synthetic subject.",
        "synthetic-missing-subject",
        Buffer.alloc(32, 1),
      ],
    ),
    { code: "23503" },
  );

  if (interrupted) throw new Error("Disposable recovery proof interrupted");
  console.log(
    JSON.stringify({
      server: (await admin.query("SHOW server_version")).rows[0].server_version,
      archiveSizeBytes: archiveBytes.length,
      archiveSha256,
      restoredMigrations: expected.migrations.length,
      restoredSyntheticSupportRows: expected.support.length,
      restoredForeignKeyEnforced: true,
      migrationsAfterRestore: 0,
      restoreElapsedMs,
      scope: "disposable local logical backup only; not production RTO/RPO or recovery evidence",
    }),
  );
} finally {
  cleaningUp = true;
  await Promise.allSettled(pools.map((pool) => pool.end()));
  if (startupAttempted) {
    const stop = ["-D", cluster, "-m", "fast", "-w", "-t", "20", "stop"];
    if (!startupConfirmed) {
      // Only attempt to stop a positively identified process; preserve evidence either way.
      const status = await run("pg_ctl", ["-D", cluster, "status"], true);
      if (status === 0) await run("pg_ctl", stop, true);
      throw new Error(
        "Startup did not confirm; preserving the disposable directory for inspection",
      );
    }
    // A successful waited stop is required before recursive removal.
    await run("pg_ctl", stop);
  }
  const resolved = await realpath(tempRoot);
  assert.ok(
    resolved === tempRoot &&
      path.dirname(resolved) === tempParent &&
      path.basename(resolved).startsWith(prefix),
    "Refusing cleanup outside allocated disposable directory",
  );
  await rm(resolved, { recursive: true, force: true });
  process.off("SIGINT", interrupt);
  process.off("SIGTERM", interrupt);
}
