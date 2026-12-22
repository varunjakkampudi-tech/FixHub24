import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// GitHub Pages preview (VITE_BASE_PATH=/FixHub24/):
// static SPA shell under the repo subpath. Local dev and the VPS build
// keep base "/" and full SSR — unchanged unless those env vars are set.
const basePath = process.env.VITE_BASE_PATH ?? "/";

// Demo/production separation: in a non-fixture production build, alias
// every demo-only module to demo-stub.ts so SAMPLE personas/data/copy are
// excluded from the shipped bundle entirely. Fixture builds (Pages
// preview, Playwright), dev and tests keep the real demo modules.
// demo-mode.ts itself is never stubbed: DEMO_MODE_ENABLED must fold to
// false at build time.
const DEMO_MODULE =
  /(?:^|\/)(?:demo-(?!mode(?:\.|$)|stub(?:\.|$))[\w-]+|communications-(?:copy|model|ui)|location-(?:copy|model|ui)|registry-admin|app-screens)(?:\/[\w-]+)?(?:\.[tj]sx?)?$/;
const demoStubPlugin = {
  name: "fixhub24-demo-stub",
  enforce: "pre" as const,
  resolveId(source: string) {
    if (DEMO_MODULE.test(source)) {
      return new URL("./src/features/fixhub24/demo-stub.ts", import.meta.url).pathname;
    }
    return null;
  },
};

export default defineConfig(({ command, mode }) => ({
  base: basePath,
  plugins: [
    ...(command === "build" && mode !== "fixture" ? [demoStubPlugin] : []),
    tanstackStart(),
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:4000",
      "/health": "http://127.0.0.1:4000",
      "/docs": "http://127.0.0.1:4000",
    },
  },
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    // Matches tsconfig target; avoids transpiling to older syntax than the
    // browsers this PWA supports, keeping the entry bundle smaller.
    target: "es2022",
    // All supported browsers implement modulepreload natively; skip the
    // polyfill injected into the entry chunk.
    modulePreload: {
      polyfill: false,
      // The demo-vendor chunk is only reached through dynamic imports in
      // demo mode; never modulepreload it on public pages.
      resolveDependencies: (_filename, deps) => deps.filter((dep) => !dep.includes("demo-vendor")),
    },
    // Never inline assets as base64 into JS: small image thumbnails would
    // otherwise bloat the entry bundle and block parsing; separate files
    // are cacheable and load in parallel.
    assetsInlineLimit: 0,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        // Demo-only modules (and their zod dependency) are shared
        // by many lazy route chunks, so the bundler would otherwise hoist
        // them into the entry chunk every public page downloads. Pin them
        // to their own chunk, loaded only when a demo/auth surface needs it.
        codeSplitting: {
          groups: [
            {
              name: "demo-vendor",
              // Note: sonner is deliberately excluded — the lazy Toaster
              // loads it on every page, and grouping it here would drag the
              // whole demo chunk along with it.
              test: /node_modules\/zod\/|src\/features\/fixhub24\/(demo-model|demo-copy|demo-provider|demo-controls|demo-price|demo-hydration|communications-model|communications-copy|location-model|location-copy|location-ui)\./,
              priority: 10,
              // Only the matched modules: their shared dependencies (react,
              // radix, lucide, locales) must stay in the entry/shared chunks.
              includeDependenciesRecursively: false,
            },
            {
              // Bilingual message catalogue (~200 kB source, both locales
              // in one module): pin it to its own chunk instead of letting
              // it hoist into the shared entry chunk, so copy edits and
              // app-code deploys stop busting each other's cache. It is a
              // static import of the root context, so it stays in the
              // modulepreload list — same first-load bytes, no waterfall.
              // Splitting en/te into separate lazy chunks is not safe yet:
              // t() is synchronous, SSR renders the default locale, and
              // the catalogue stores [en, te] tuples in one object.
              name: "locales",
              test: /src\/features\/fixhub24\/locales\./,
              priority: 10,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/test/**/*.test.{ts,tsx}", "api/test/**/*.test.ts"],
    setupFiles: ["./src/test/setup.ts"],
    testTimeout: 15000,
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/features/**/*.{ts,tsx}", "api/**/*.ts"],
      exclude: ["src/test/**", "api/test/**", "**/*.d.ts"],
      // Thresholds trail measured coverage by ~1pt so unrelated churn does
      // not flake CI; raise them as coverage grows.
      thresholds: { lines: 86, functions: 76, branches: 74, statements: 84 }, // measured 2026-12-18 Workshop Precision: lines 87.52, statements 85.95, functions 77.74, branches 75.17
    },
  },
}));
