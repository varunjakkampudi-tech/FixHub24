import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tanstackStart(), react(), tailwindcss()],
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
      // Thresholds set from measured phase-2 baseline; raise as coverage grows.
      thresholds: { lines: 50, functions: 40, branches: 38, statements: 50 }, // measured 2026-12-17: lines 57, statements 54.57, functions 44.04, branches 41.79
    },
  },
});
