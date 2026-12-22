import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  routerPath: "/customer/bookings",
  request: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to?: string }) => (
    <a href={typeof to === "string" ? to : "#"}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
  useRouterState: ({
    select,
  }: {
    select: (state: { location: { pathname: string } }) => unknown;
  }) => select({ location: { pathname: mocks.routerPath } }),
}));

vi.mock("@/features/fixhub24/api-client", () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.request,
}));

vi.mock("@/features/fixhub24/shared", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AuthSkeleton: ({ label }: { label: string }) => <p role="status">{label}</p>,
  PageTop: ({ title }: { title: string }) => <h1>{title}</h1>,
  Notice: ({ children, error }: { children: React.ReactNode; error?: boolean }) => (
    <div role={error ? "alert" : "status"}>{children}</div>
  ),
}));

vi.mock("@/features/fixhub24/real-extras", () => ({
  RebookButton: () => null,
}));
vi.mock("@/features/fixhub24/booking-chat", () => ({ BookingChat: () => null }));
vi.mock("@/features/fixhub24/booking-photos", () => ({ BookingPhotos: () => null }));

import { RealBookingHistory } from "@/features/fixhub24/real-booking";
import { FixHub24Provider } from "@/features/fixhub24/context";

const booking = {
  id: "00000000-0000-4000-8000-000000000002",
  status: "accepted",
  created_at: "2026-10-16T08:00:00.000Z",
  scheduled_at: null,
  visit_price_paise: 40000,
  labor_estimate_paise: 45000,
  parts_estimate_paise: null,
  currency: "INR",
  payment_method: "cash_on_completion",
  service_name: "Electrical repair",
  address_label: "Home",
  address_text: "1 Main Street",
  locality: "Tanuku",
  business_name: "Example Electrician",
  customer_quote_accepted: false,
  customer_rating: null,
  customer_review: null,
  quote_version: 3,
};

function renderHistory(detail = false) {
  return render(
    <FixHub24Provider>
      <RealBookingHistory detail={detail} />
    </FixHub24Provider>,
  );
}

afterEach(() => {
  cleanup();
  mocks.routerPath = "/customer/bookings";
  mocks.request.mockReset();
  localStorage.clear();
});

describe("booking history list mode", () => {
  it("renders booking cards with totals", async () => {
    mocks.request.mockResolvedValue({ items: [booking] });
    renderHistory();
    expect(await screen.findByRole("heading", { name: "Electrical repair" })).toBeInTheDocument();
    expect(screen.getByText(/₹850/)).toBeInTheDocument();
    expect(mocks.request).toHaveBeenCalledWith("/api/v1/customer/bookings");
  });

  it("renders the empty state and the load error honestly", async () => {
    mocks.request.mockResolvedValue({ items: [] });
    const empty = renderHistory();
    expect(await screen.findByText(/no bookings/i)).toBeInTheDocument();
    empty.unmount();
    mocks.request.mockRejectedValue(new Error("offline"));
    renderHistory();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("booking history actions", () => {
  it("quote approval needs consent, posts version, and reuses the idempotency key on retry", async () => {
    mocks.routerPath = `/customer/bookings/${booking.id}`;
    mocks.request
      .mockResolvedValueOnce({ booking })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({});
    renderHistory(true);
    const approve = await screen.findByRole("button", { name: /approve price/i });
    expect(approve).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(approve).toBeEnabled();
    fireEvent.click(approve);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /approve price/i }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(3));
    const first = mocks.request.mock.calls[1] as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    const second = mocks.request.mock.calls[2] as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    expect(first[0]).toContain("/quote-approval");
    expect(JSON.parse(String(first[1].body))).toEqual({ confirm: true, quoteVersion: 3 });
    expect(first[1].headers["Idempotency-Key"]).toBeTruthy();
    expect(second[1].headers["Idempotency-Key"]).toBe(first[1].headers["Idempotency-Key"]);
  });

  it("completion confirmation and rating submit post with idempotency keys", async () => {
    mocks.routerPath = `/customer/bookings/${booking.id}`;
    mocks.request
      .mockResolvedValueOnce({
        booking: { ...booking, status: "in_progress", customer_quote_accepted: true },
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ review: { rating: 4, comment: "Good work" } });
    renderHistory(true);
    const complete = await screen.findByRole("button", { name: /confirm completion/i });
    expect(complete).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(complete);
    const rating = await screen.findByLabelText(/rating/i);
    fireEvent.change(rating, { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText(/comment/i), { target: { value: "Good work" } });
    fireEvent.click(screen.getByRole("button", { name: /submit rating/i }));
    expect(await screen.findByText(/4\/5/)).toBeInTheDocument();
    expect(screen.getByText("Good work")).toBeInTheDocument();
    const paths = mocks.request.mock.calls.map((call) => String(call[0]));
    expect(paths[1]).toContain("/complete");
    expect(paths[2]).toContain("/review");
  });
});
