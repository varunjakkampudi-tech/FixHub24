#!/usr/bin/env node
// GitHub Pages frontend build: production (demo OFF, demo modules stubbed),
// base /FixHub24/, real API at VITE_FIXHUB24_API_BASE_URL. Renders shell
// once, writes index.html + 404.html SPA fallback into dist-pages/client.
import { spawn } from "node:child_process";
import { copyFile, writeFile } from "node:fs/promises";

const env = {
  ...process.env,
  VITE_FIXHUB24_DEMO_MODE: "false",
  VITE_FIXHUB24_API_BASE_URL: process.env.VITE_FIXHUB24_API_BASE_URL ?? "https://fixhub24-api.oraone.in",
  VITE_BASE_PATH: "/FixHub24/",
};
const run = (args, extraEnv = env) =>
  new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, args, { stdio: "inherit", env: extraEnv });
    proc.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
  });

await run([
  "node_modules/vite/bin/vite.js",
  "build",
  "--mode",
  "production",
  "--outDir",
  "dist-pages",
]);

const PORT = 5196;
const preview = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--mode",
    "production",
    "--outDir",
    "dist-pages",
    "--port",
    String(PORT),
    "--host",
    "127.0.0.1",
    "--strictPort",
  ],
  { stdio: "pipe", env },
);
try {
  let html = "";
  for (let i = 0; i < 60 && !html; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/FixHub24/`);
      if (res.ok) html = await res.text();
    } catch {
      /* preview not up yet */
    }
    if (!html) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!html.includes("/FixHub24/assets/"))
    throw new Error("app shell does not reference /FixHub24/ assets; refusing to publish");
  await writeFile("dist-pages/client/index.html", html);
  await copyFile("dist-pages/client/index.html", "dist-pages/client/404.html");
  console.log("Pages shell written: dist-pages/client/index.html + 404.html");
} finally {
  preview.kill("SIGKILL");
}
