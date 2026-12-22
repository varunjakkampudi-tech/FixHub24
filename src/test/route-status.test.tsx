import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FixHub24Provider } from "../features/fixhub24/context";
import { OfflineBanner } from "../features/fixhub24/offline-banner";

const routerState = vi.hoisted(() => ({ isLoading: false }));

vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (state: { isLoading: boolean }) => boolean }) =>
    select(routerState),
}));

import { NavigationProgress, RoutePending } from "@/components/ui/route-pending";

afterEach(() => {
  routerState.isLoading = false;
  vi.useRealTimers();
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
});

describe("route status surfaces", () => {
  it("pending screen announces loading and hides skeleton blocks from AT", () => {
    const { container } = render(<RoutePending />);
    const main = screen.getByRole("status");
    expect(main).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(3);
    expect(container.querySelector('[aria-hidden="true"] .skeleton')).not.toBeNull();
  });

  it("navigation progress appears only while the router is loading", () => {
    vi.useFakeTimers();
    routerState.isLoading = true;
    const { rerender } = render(<NavigationProgress />);
    // Delayed so instant navigations never flash the bar.
    expect(screen.queryByRole("progressbar")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    routerState.isLoading = false;
    rerender(<NavigationProgress />);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("offline banner shows while offline and confirms reconnection", () => {
    vi.useFakeTimers();
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    const { container } = render(
      <FixHub24Provider>
        <OfflineBanner />
      </FixHub24Provider>,
    );
    expect(container.querySelector(".offline-banner")).toHaveTextContent(/offline|ఆఫ్‌లైన్/);

    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(container.querySelector(".offline-banner.is-back-online")).toHaveTextContent(
      /Back online|మళ్లీ ఆన్‌లైన్/,
    );

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(container.querySelector(".offline-banner")).toBeNull();
  });
});
