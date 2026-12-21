import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to?: string }) => (
    <a href={typeof to === "string" ? to : "#"}>{children}</a>
  ),
}));

import { FixHub24Provider } from "@/features/fixhub24/context";
import { CookieConsentBanner } from "@/features/fixhub24/cookie-consent";

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.style.removeProperty("--cookie-banner-offset");
  vi.restoreAllMocks();
});

describe("cookie banner focus reserve", () => {
  it("publishes its measured footprint and removes it after a choice", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: window.innerHeight - 140,
      bottom: window.innerHeight - 16,
      height: 124,
      left: 16,
      right: 400,
      width: 384,
      x: 16,
      y: window.innerHeight - 140,
      toJSON: () => ({}),
    } as DOMRect);
    render(
      <FixHub24Provider>
        <CookieConsentBanner />
      </FixHub24Provider>,
    );
    expect(document.documentElement.style.getPropertyValue("--cookie-banner-offset")).toBe(
      "140px",
    );
    fireEvent.click(screen.getByRole("button", { name: /essential only/i }));
    expect(document.documentElement.style.getPropertyValue("--cookie-banner-offset")).toBe("");
    expect(screen.queryByRole("button", { name: /essential only/i })).not.toBeInTheDocument();
  });
});
