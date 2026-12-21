import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useRouterState: () => "/",
}));

import { isDemoModeEnabled, DEMO_MODE_ENABLED } from "@/features/fixhub24/demo-mode";
import { resolveApiSession } from "@/features/fixhub24/api-client";
import { FixHub24Provider } from "@/features/fixhub24/context";
import { DemoOnly, NotAvailablePage } from "@/features/fixhub24/not-available";
import {
  CookieConsentBanner,
  readCookieConsent,
  saveCookieConsent,
} from "@/features/fixhub24/cookie-consent";
import { TechnicianPage } from "@/features/fixhub24/workspaces";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("demo mode gating", () => {
  it("requires the explicit flag and a non-production build", () => {
    expect(isDemoModeEnabled({})).toBe(false);
    expect(isDemoModeEnabled({ VITE_FIXHUB24_DEMO_MODE: "true" })).toBe(true);
    expect(isDemoModeEnabled({ VITE_FIXHUB24_DEMO_MODE: "1" })).toBe(false);
    expect(isDemoModeEnabled({ PROD: true, VITE_FIXHUB24_DEMO_MODE: "true" })).toBe(false);
    expect(DEMO_MODE_ENABLED).toBe(false);
  });

  it("fails closed when /auth/me is missing (404 is unavailable, never demo)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));
    await expect(resolveApiSession()).resolves.toEqual({ mode: "unavailable", roles: [] });
  });

  it("fails closed on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(resolveApiSession()).resolves.toEqual({ mode: "unavailable", roles: [] });
  });

  it("DemoOnly renders the honest not-available state without demo mode", () => {
    render(
      <FixHub24Provider>
        <DemoOnly>
          <p>fictional marketplace</p>
        </DemoOnly>
      </FixHub24Provider>,
    );
    expect(screen.queryByText("fictional marketplace")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Not available yet" })).toBeInTheDocument();
  });

  it("technician workspace shows not-available instead of demo jobs", () => {
    render(
      <FixHub24Provider>
        <TechnicianPage page="jobs" />
      </FixHub24Provider>,
    );
    expect(screen.getByRole("heading", { name: "Technician" })).toBeInTheDocument();
    // Demo SAMPLE-persona entry/switch must never ship in production UI.
    expect(screen.queryByTestId("demo-persona-entry")).not.toBeInTheDocument();
    expect(screen.queryByTestId("demo-persona-switch")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Choose a SAMPLE persona/);
  });

  it("not-available page is localized and claims no booking was sent", () => {
    render(
      <FixHub24Provider>
        <NotAvailablePage />
      </FixHub24Provider>,
    );
    expect(screen.getByText(/No booking, payment or message has been sent/)).toBeInTheDocument();
  });
});

describe("cookie consent persistence", () => {
  it("persists and reloads the choice", () => {
    expect(readCookieConsent()).toBeNull();
    saveCookieConsent(false);
    expect(readCookieConsent()).toMatchObject({ essential: true, analytics: false });
    saveCookieConsent(true);
    expect(readCookieConsent()).toMatchObject({ essential: true, analytics: true });
  });

  it("banner records essential-only choice and hides", async () => {
    render(
      <FixHub24Provider>
        <CookieConsentBanner />
      </FixHub24Provider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Essential only" }));
    expect(readCookieConsent()).toMatchObject({ analytics: false });
    expect(screen.queryByRole("button", { name: "Essential only" })).not.toBeInTheDocument();
  });
});

import { normalizeApiBaseUrl } from "@/features/fixhub24/api-client";
describe("api base url", () => {
  it("accepts https API origin, rejects insecure/credentialed", () => {
    expect(normalizeApiBaseUrl("https://fixhub24-api.oraone.in/")).toBe("https://fixhub24-api.oraone.in");
    expect(normalizeApiBaseUrl("http://evil.example")).toBe("");
    expect(normalizeApiBaseUrl("https://user:pass@evil.example")).toBe("");
    expect(normalizeApiBaseUrl("")).toBe("");
  });
});
