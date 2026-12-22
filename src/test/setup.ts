import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Flake hardening: the 1s default waitFor budget is too tight on loaded CI
// runners and made async UI assertions timing-dependent. 5s stays well
// inside the 15s per-test timeout while removing that race.
configure({ asyncUtilTimeout: 5_000 });

// Flake hardening: no test may leak fake timers or web storage into the next
// test in the same file. Tests that install fake timers already restore them;
// this makes the restore unconditional, and clears locale/draft storage so
// ordering can never change a later test's starting state.
// The product default is English (en-IN, no stored preference). Most suites
// assert English copy, so seed a stored English choice before each test —
// which also exercises "stored choice is respected". Tests for the
// first-visit default remove the key explicitly before rendering.
beforeEach(() => {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem("fixhub24-locale", "en-IN");
    } catch {
      // Storage unavailable in this environment; nothing to seed.
    }
  }
});

afterEach(() => {
  vi.useRealTimers();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // Storage unavailable in this environment; nothing to clear.
    }
  }
});

if (typeof window !== "undefined") {
  Object.defineProperty(window, "scrollTo", {
    writable: true,
    value: () => {},
  });
}

if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}
