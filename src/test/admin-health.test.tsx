import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminHealthDiagnostics } from "@/features/fixhub24/admin-health";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("admin API health diagnostics", () => {
  it("shows separate liveness and readiness results from the API", async () => {
    const fetch = vi.fn(
      async (input: RequestInfo | URL) =>
        new Response(
          JSON.stringify(
            input === "/health/live"
              ? { status: "alive", mode: "test" }
              : { status: "ready", mode: "test" },
          ),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetch);

    render(<AdminHealthDiagnostics locale="en-IN" />);

    expect(await screen.findByText("alive · test")).toBeInTheDocument();
    expect(screen.getByText("ready · test")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/health/live",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(fetch).toHaveBeenCalledWith(
      "/health/ready",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("reports liveness without waiting for a slower readiness dependency", async () => {
    let finishReady!: (response: Response) => void;
    const fetch = vi.fn((input: RequestInfo | URL) =>
      input === "/health/live"
        ? Promise.resolve(
            new Response(JSON.stringify({ status: "alive", mode: "test" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          )
        : new Promise<Response>((resolve) => {
            finishReady = resolve;
          }),
    );
    vi.stubGlobal("fetch", fetch);

    render(<AdminHealthDiagnostics locale="en-IN" />);

    expect(await screen.findByText("alive · test")).toBeInTheDocument();
    expect(screen.getByText("Checking…")).toBeInTheDocument();
    finishReady(
      new Response(JSON.stringify({ status: "ready", mode: "test" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    expect(await screen.findByText("ready · test")).toBeInTheDocument();
  });

  it("times out a stalled health request without discarding the completed check", async () => {
    vi.useFakeTimers();
    let readySignal: AbortSignal | null | undefined;
    let readinessAttempts = 0;
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const isLive = input === "/health/live";
      if (isLive || ++readinessAttempts > 1) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: isLive ? "alive" : "ready" }), { status: 200 }),
        );
      }
      readySignal = init?.signal;
      return new Promise<Response>((_, reject) => {
        readySignal?.addEventListener(
          "abort",
          () => reject(new DOMException("Request aborted", "AbortError")),
          { once: true },
        );
      });
    });
    vi.stubGlobal("fetch", fetch);
    render(<AdminHealthDiagnostics locale="en-IN" />);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("alive")).toBeInTheDocument();
    const refresh = screen.getByRole("button", { name: "Refresh checks" });
    expect(refresh).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(7999));
    expect(refresh).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(readySignal?.aborted).toBe(true);
    expect(screen.getByText("alive")).toBeInTheDocument();
    expect(screen.getByText("Check unavailable.")).toBeInTheDocument();
    expect(refresh).toBeEnabled();
    fireEvent.click(refresh);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByText("Check unavailable.")).not.toBeInTheDocument();
  });

  it("aborts pending health requests and clears their deadlines when unmounted", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const signal = init?.signal;
        if (!signal) throw new Error("Expected a health check signal");
        signals.push(signal);
        return new Promise<Response>((_, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Request aborted", "AbortError")),
            { once: true },
          );
        });
      }),
    );
    const before = vi.getTimerCount();
    const { unmount } = render(<AdminHealthDiagnostics locale="en-IN" />);
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => !signal.aborted)).toBe(true);
    // Two health-check deadlines plus the API client's per-request timeouts.
    expect(vi.getTimerCount()).toBe(before + 4);

    await act(async () => unmount());
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(before);
  });

  it("shows a safe correlation reference on failure without exposing raw error details", async () => {
    const requestId = "11111111-2222-4333-8444-555555555555";
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      input === "/health/live"
        ? new Response(JSON.stringify({ status: "alive", mode: "test" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        : new Response(
            JSON.stringify({
              error: { code: "INTERNAL_ERROR", message: "sensitive internal detail" },
              requestId,
            }),
            {
              status: 500,
              headers: { "content-type": "application/json", "x-request-id": requestId },
            },
          ),
    );
    vi.stubGlobal("fetch", fetch);

    render(<AdminHealthDiagnostics locale="en-IN" />);

    expect(await screen.findByText("Check unavailable.")).toBeInTheDocument();
    expect(screen.getByText(requestId)).toBeInTheDocument();
    expect(screen.queryByText("sensitive internal detail")).not.toBeInTheDocument();
  });
});
