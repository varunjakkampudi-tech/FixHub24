// @vitest-environment node
import { fork } from "node:child_process";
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

it("runs the real API entrypoint locally and exits cleanly via its shutdown handler", async () => {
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
  child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr?.resume();
  child.on("error", (error) => {
    launchError = error;
  });
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once("close", (code, signal) => resolve({ code, signal }));
  });
  let exited = false;
  void exit.then(() => {
    exited = true;
  });

  const logs = () =>
    stdout.split("\n").flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });

  try {
    await vi.waitFor(
      () => {
        if (launchError) throw launchError;
        expect(exited).toBe(false);
        expect(logs()).toContainEqual(
          expect.objectContaining({
            msg: "FixHub24 API listening",
            host,
            port,
          }),
        );
      },
      { timeout: 8000 },
    );
    // Only connect after this child confirms that it acquired the chosen loopback port.
    const url = `http://${host}:${port}`;
    const live = await fetch(`${url}/health/live`, {
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    expect(live.status).toBe(200);
    expect(await live.json()).toEqual({ status: "alive", mode: "development" });
    const ready = await fetch(`${url}/health/ready`, {
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    expect(ready.status).toBe(200);
    expect(await ready.json()).toMatchObject({ status: "ready", mode: "development" });

    await new Promise<void>((resolve, reject) => {
      child.send("invoke-shutdown-handler", (error) => (error ? reject(error) : resolve()));
    });
    await vi.waitFor(() => expect(exited).toBe(true), { timeout: 5000 });
    expect(await exit).toEqual({ code: 0, signal: null });
    expect(logs()).toContainEqual(
      expect.objectContaining({
        msg: "Closing API server",
        signal: "SIGTERM",
      }),
    );
  } finally {
    if (!exited) {
      child.kill();
      await vi.waitFor(() => expect(exited).toBe(true), { timeout: 5000 });
    }
    const resolved = await realpath(directory);
    expect(resolved).toBe(directory);
    expect(path.dirname(resolved)).toBe(parent);
    expect(path.basename(resolved).startsWith(prefix)).toBe(true);
    await rmdir(resolved);
  }
}, 30000);
