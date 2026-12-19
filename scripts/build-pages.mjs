#!/usr/bin/env node
// GitHub Pages frontend preview build.
// Builds the demo/fixture frontend with base /FixHub24/, renders the app
// shell once through the preview server, and writes it as index.html +
// 404.html (SPA fallback for deep links) into dist-pages/client.
// Demo mode is ON: fictional sample data only, labelled in the UI.
// No real backend/accounts/payments; the real stack deploys to VPS later.
import { spawn } from "node:child_process";
import { copyFile, writeFile } from "node:fs/promises";

const env = {
  ...process.env,
  VITE_FIXHUB24_DEMO_MODE: "true",
  VITE_BASE_PATH: "/FixHub24/",
  FIXHUB24_PAGES: "true",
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
  "fixture",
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
    "fixture",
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
