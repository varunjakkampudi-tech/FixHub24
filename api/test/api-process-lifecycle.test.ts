// @vitest-environment node
import { fork, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, realpath, rmdir } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";

const host = "127.0.0.1";
const prefix = "fixhub24-api-lifecycle-proof-";

async function unusedLoopbackPort() {
  const socket = net.createServer();
  socket.listen(0, host);
  await once(socket, "listening");
  const address = socket.address();
  socket.close();
  await once(socket, "close");
  if (!address || typeof address === "string") throw new Error("Expected TCP address");
  return address.port;
}

type SpawnedApi = {
  child: ChildProcess;
  port: number;
  directory: string;
  parent: string;
  exit: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  isExited: () => boolean;
  logs: () => Array<Record<string, unknown>>;
};

/**
 * Spawn the real entrypoint on a probed-free port and wait (event-driven,
 * not sleep-polled) for its listening log line. Returns null only when the
 * child exits before listening — the one genuinely racy outcome, since the
 * probed port can be claimed by another process between probe and bind
 * (parseApiPort rejects 0, so the child cannot take an ephemeral port
 * itself). The caller retries that case with a fresh port; every other
 * failure (timeout, launch error, wrong log) still fails the test.
 */
async function spawnApiUntilListening(): Promise<SpawnedApi | null> {
  const tsxLoader = import.meta.resolve("tsx");
  const port = await unusedLoopbackPort();
  const parent = await realpath(os.tmpdir());
  const directory = await mkdtemp(path.join(parent, prefix));
  // Deliberately allowlist process essentials only; never forward service credentials or load a repo .env.
  const env = Object.fromEntries(
    ["SystemRoot", "WINDIR", "PATH", "TEMP", "TMP"].flatMap((key) =>
      process.env[key] ? [[key, process.env[key]]] : [],
    ),
  );
  const child = fork(
    fileURLToPath(new URL("./fixtures/local-api-process.mjs", import.meta.url)),
    [],
    {
      cwd: directory,
      env: {
        ...env,
        NODE_ENV: "development",
        API_HOST: host,
        API_PORT: String(port),
        JWT_SECRET: randomBytes(32).toString("hex"),
      },
      execArgv: ["--import", tsxLoader],
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    },
  );

  let stdout = "";
  let launchError: Error | undefined;
  let exited = false;
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once("close", (code, signal) => {
      exited = true;
      resolve({ code, signal });
    });
  });
  const logs = () =>
    stdout.split("\n").flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
  const listening = () =>
    logs().some(
      (entry) =>
        entry.msg === "FixHub24 API listening" && entry.host === host && entry.port === port,
    );

  const outcome = await new Promise<"listening" | "exited">((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`API child neither listened nor exited within 15s on port ${port}`));
    }, 15_000);
    const cleanup = () => {
      clearTimeout(timer);
      child.off("error", onError);
      // The stdout listener stays attached: the caller still asserts on
      // later log lines (e.g. "Closing API server") via logs().
    };
    const onData = (chunk: string) => {
      stdout += chunk;
      if (listening()) {
        cleanup();
        resolve("listening");
      }
    };
    const onError = (error: Error) => {
      launchError = error;
    };
    child.stdout?.setEncoding("utf8").on("data", onData);
    child.stderr?.resume();
    child.on("error", onError);
    void exit.then(() => {
      // A listening child that later exits is handled by the caller; only
      // exit-before-listening is the retryable port race.
      if (!listening()) {
        cleanup();
        resolve("exited");
      }
    });
  }).catch(async (error: unknown) => {
    if (!exited) {
      child.kill();
      await exit;
    }
    await rmdir(directory).catch(() => undefined);
    throw error;
  });

  if (launchError) throw launchError;
  if (outcome === "exited") {
    await rmdir(directory).catch(() => undefined);
    return null;
  }
  return { child, port, directory, parent, exit, isExited: () => exited, logs };
}

it("runs the real API entrypoint locally and exits cleanly via its shutdown handler", async () => {
  let spawned: SpawnedApi | null = null;
  for (let attempt = 0; attempt < 3 && !spawned; attempt += 1) {
    spawned = await spawnApiUntilListening();
  }
  if (!spawned) throw new Error("API child exited before listening on 3 consecutive ports");
  const { child, port, directory, parent, exit, logs } = spawned;

  try {
    // Only connect after this child confirms that it acquired the chosen loopback port.
    const url = `http://${host}:${port}`;
    const live = await fetch(`${url}/health/live`, {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    expect(live.status).toBe(200);
    expect(await live.json()).toEqual({ status: "alive", mode: "development" });
    const ready = await fetch(`${url}/health/ready`, {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    expect(ready.status).toBe(200);
    expect(await ready.json()).toMatchObject({ status: "ready", mode: "development" });

    await new Promise<void>((resolve, reject) => {
      child.send("invoke-shutdown-handler", (error) => (error ? reject(error) : resolve()));
    });
    await vi.waitFor(() => expect(spawned.isExited()).toBe(true), { timeout: 10_000 });
    expect(await exit).toEqual({ code: 0, signal: null });
    expect(logs()).toContainEqual(
      expect.objectContaining({
        msg: "Closing API server",
        signal: "SIGTERM",
      }),
    );
  } finally {
    if (!spawned.isExited()) {
      child.kill();
      await vi.waitFor(() => expect(spawned.isExited()).toBe(true), { timeout: 10_000 });
    }
    const resolved = await realpath(directory);
    expect(resolved).toBe(directory);
    expect(path.dirname(resolved)).toBe(parent);
    expect(path.basename(resolved).startsWith(prefix)).toBe(true);
    await rmdir(resolved);
  }
}, 60_000);
