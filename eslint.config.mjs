import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "dist-api/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "src/routeTree.gen.ts",
      "public/sw.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "api/**/*.ts", "e2e/**/*.ts"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-var": "error",
      "prefer-const": "error",
      "no-unexpected-multiline": "off", // Prettier owns line breaks
      "no-control-regex": "off", // intentional control-char sanitisation in API validators
      "no-useless-assignment": "warn",
      // Exhaustive deps is an error: a missing dependency is a stale-
      // closure bug (locale/identity changes silently not re-running an
      // effect), not a style warning. No disable comments for it.
      "react-hooks/exhaustive-deps": "error",
      // react-hooks v7 strict compiler-era rules: warn until refactored;
      // rules-of-hooks remains an error via the recommended preset.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
    },
  },
  {
    files: ["scripts/**/*.{js,mjs}", "*.config.{js,mjs,ts}", "api/test/fixtures/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        Buffer: "readonly",
        URL: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        structuredClone: "readonly",
        fetch: "readonly",
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Playwright page.evaluate/addInitScript callbacks execute in the
    // browser, so browser globals are defined there (not in Node).
    files: [
      "scripts/capture-screenshots.mjs",
      "scripts/interaction-crawl.mjs",
      "scripts/responsive-check.mjs",
    ],
    languageOptions: {
      globals: {
        document: "readonly",
        localStorage: "readonly",
        sessionStorage: "readonly",
        getComputedStyle: "readonly",
      },
    },
  },
  {
    // Cleanup failures in the proof script must surface, not be swallowed.
    files: [
      "scripts/notification-outbox-postgres-proof.mjs",
      "scripts/backup-restore-postgres-proof.mjs",
    ],
    rules: { "no-unsafe-finally": "off" },
  },
  {
    // Validator scripts initialise inventories before try/catch reassignment.
    files: ["scripts/validate-documentation.mjs"],
    rules: { "no-useless-assignment": "off" },
  },
);
