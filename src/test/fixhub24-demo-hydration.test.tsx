import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FixHub24Provider } from "@/features/fixhub24/context";
import { DemoProvider } from "@/features/fixhub24/demo-provider";
import { DemoHydration } from "@/features/fixhub24/demo-hydration";
import { useDemo } from "@/features/fixhub24/demo-context";

function SessionSummary() {
  const { persona, error } = useDemo();
  return (
    <>
      <p>{persona?.id ?? "No active preview session"}</p>
      {error && <p>{error}</p>}
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("preview startup hydration", () => {
  it("keeps the loading announcement outside the busy region and hides placeholder graphics", () => {
    render(<DemoHydration />);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Getting your service preview ready");
    expect(status).toHaveTextContent("మీ సేవా ప్రివ్యూను సిద్ధం చేస్తున్నాం");
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("aria-busy", "true");
    const visibleMessage = within(main).getByText(/Getting your service preview ready/);
    expect(visibleMessage.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("restores the browser preview session before rendering session-dependent content", async () => {
    sessionStorage.setItem("fixhub24-demo-persona", "sample-m1");

    render(
      <FixHub24Provider>
        <DemoProvider>
          <SessionSummary />
        </DemoProvider>
      </FixHub24Provider>,
    );

    expect(await screen.findByText("sample-m1")).toBeInTheDocument();
    expect(screen.queryByText(/Getting your service preview ready/)).not.toBeInTheDocument();
  });

  it("leaves the loading state and explains when browser storage cannot initialize", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage disabled", "SecurityError");
    });

    render(
      <FixHub24Provider>
        <DemoProvider>
          <SessionSummary />
        </DemoProvider>
      </FixHub24Provider>,
    );

    expect(await screen.findByText("No active preview session")).toBeInTheDocument();
    expect(
      screen.getByText("Browser storage is unavailable. Changes may not be saved in this preview."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Getting your service preview ready/)).not.toBeInTheDocument();
  });
});
