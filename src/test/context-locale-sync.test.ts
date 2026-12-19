import { afterEach, describe, expect, it, vi } from "vitest";

import { loadProfileLocale, syncLocaleToProfile } from "@/features/fixhub24/context";
import type { Locale } from "@/features/fixhub24/locales";

/**
 * Profile-locale sync is best-effort and fail-closed: guests make no request,
 * only authenticated sessions sync, and failures never block the toggle.
 * Fetch is stubbed per test; no network or timers involved.
 */

function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
function setCsrfCookie() {
  document.cookie = "fixhub24_csrf=test-csrf-token; path=/";
}
function clearCookies() {
  document.cookie = "fixhub24_csrf=; path=/; max-age=0";
  document.cookie = "__Host-fixhub24_csrf=; path=/; max-age=0";
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearCookies();
});

describe("profile locale sync", () => {
  it("guests without a session cookie make no request", async () => {
    clearCookies();
    const fetchMock = stubFetch(async () => json({ authenticated: true, roles: ["customer"] }));
    await expect(syncLocaleToProfile("te-IN")).resolves.toBe(false);
    await expect(loadProfileLocale()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unsupported locales never sync", async () => {
    setCsrfCookie();
    const fetchMock = stubFetch(async () => json({ authenticated: true, roles: ["customer"] }));
    await expect(syncLocaleToProfile("hi-IN" as Locale)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("authenticated sessions PATCH the chosen locale with the CSRF header", async () => {
    setCsrfCookie();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    stubFetch(async (url, init) => {
      calls.push({ url, init });
      if (url === "/api/v1/auth/me") return json({ authenticated: true, roles: ["customer"] });
      return json({ profile: { locale: "te-IN" } });
    });
    await expect(syncLocaleToProfile("te-IN")).resolves.toBe(true);
    const patch = calls.find((c) => c.url === "/api/v1/profile");
    expect(patch?.init?.method).toBe("PATCH");
    expect(patch?.init?.body).toBe(JSON.stringify({ locale: "te-IN" }));
    expect(new Headers(patch?.init?.headers).get("x-csrf-token")).toBe("test-csrf-token");
  });

  it("unauthenticated or unavailable sessions do not sync", async () => {
    setCsrfCookie();
    stubFetch(async () => json({ error: { code: "AUTH_REQUIRED" } }, 401));
    await expect(syncLocaleToProfile("en-IN")).resolves.toBe(false);
    await expect(loadProfileLocale()).resolves.toBeNull();

    stubFetch(async () => json({ error: { code: "NOT_FOUND" } }, 404));
    await expect(syncLocaleToProfile("en-IN")).resolves.toBe(false);
    await expect(loadProfileLocale()).resolves.toBeNull();
  });

  it("loads only supported profile locales and tolerates failures", async () => {
    setCsrfCookie();
    stubFetch(async (url) =>
      url === "/api/v1/auth/me"
        ? json({ authenticated: true, roles: ["merchant"] })
        : json({ profile: { locale: "te-IN" } }),
    );
    await expect(loadProfileLocale()).resolves.toBe("te-IN");

    stubFetch(async (url) =>
      url === "/api/v1/auth/me"
        ? json({ authenticated: true, roles: ["merchant"] })
        : json({ profile: { locale: "fr-FR" } }),
    );
    await expect(loadProfileLocale()).resolves.toBeNull();

    stubFetch(async (url) => {
      if (url === "/api/v1/auth/me") return json({ authenticated: true, roles: ["customer"] });
      throw new Error("network down");
    });
    await expect(loadProfileLocale()).resolves.toBeNull();
    await expect(syncLocaleToProfile("te-IN")).resolves.toBe(false);
  });
});
