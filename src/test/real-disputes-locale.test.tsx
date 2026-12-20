import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    className,
    title,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
    title?: string;
  }) => (
    <a href={to} className={className} title={title}>
      {children}
    </a>
  ),
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { pathname: "/merchant/disputes" } }),
  useNavigate: () => () => {},
}));

import { FixHub24Provider, useFixHub24 } from "@/features/fixhub24/context";
import { CustomerDisputes, MerchantDisputes } from "@/features/fixhub24/real-disputes";
import { NotificationsInbox } from "@/features/fixhub24/real-account";
import { AdminPage, MerchantPage } from "@/features/fixhub24/workspaces";

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];

function mockFetch(handler: (url: string, method: string, body: unknown) => unknown) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      const result = handler(url, method, body) as { status?: number; json?: unknown } | undefined;
      return new Response(JSON.stringify(result?.json ?? {}), {
        status: result?.status ?? 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}

function ui(node: React.ReactNode) {
  return render(<FixHub24Provider>{node}</FixHub24Provider>);
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.cookie = "fixhub24_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.unstubAllGlobals();
});

const dispute = {
  id: "dispute-1",
  booking_id: "12345678-1234-1234-1234-123456789abc",
  raised_by_role: "customer",
  category: "price",
  description: "The final price was higher than the accepted quote.",
  status: "in_review",
  resolution: null,
  created_at: "2026-12-17T10:00:00.000Z",
};

describe("merchant disputes", () => {
  it("lists real disputes and raises one on an eligible job only", async () => {
    let submitted = false;
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/merchant/disputes?"))
        return {
          json: {
            items: submitted
              ? [{ ...dispute, id: "dispute-2", raised_by_role: "merchant" }]
              : [dispute],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      if (url.startsWith("/api/v1/merchant/jobs?"))
        return {
          json: {
            items: [
              {
                id: "job-eligible",
                status: "completed",
                service_name: "AC repair",
                scheduled_at: "2026-12-16T10:00:00.000Z",
              },
              { id: "job-disputed", status: "disputed", service_name: "Plumbing" },
              { id: "job-cancelled", status: "cancelled", service_name: "Painting" },
            ],
            pagination: { limit: 100, offset: 0, total: 3 },
          },
        };
      if (url === "/api/v1/merchant/jobs/job-eligible/disputes" && method === "POST") {
        submitted = true;
        return { status: 201, json: { dispute: { id: "dispute-2", status: "open" } } };
      }
      return { status: 404, json: { error: { code: "NOT_FOUND", message: "missing" } } };
    });
    ui(<MerchantDisputes />);
    expect(await screen.findByText("In review")).toBeInTheDocument();
    expect(screen.getByText(/Raised by the other party/)).toBeInTheDocument();
    const jobSelect = await screen.findByLabelText("Job");
    expect(screen.getByRole("option", { name: /AC repair/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Plumbing/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Painting/ })).not.toBeInTheDocument();
    fireEvent.change(jobSelect, { target: { value: "job-eligible" } });
    fireEvent.change(screen.getByLabelText("Dispute category"), { target: { value: "no_show" } });
    fireEvent.change(screen.getByLabelText("What happened?"), {
      target: { value: "Customer was not present at the scheduled time." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.url === "/api/v1/merchant/jobs/job-eligible/disputes" &&
            call.method === "POST" &&
            JSON.stringify(call.body) ===
              JSON.stringify({
                category: "no_show",
                description: "Customer was not present at the scheduled time.",
              }),
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(/Dispute submitted/)).toBeInTheDocument();
  });

  it("shows honest empty states when there are no disputes or eligible jobs", async () => {
    mockFetch((url) => {
      if (url.startsWith("/api/v1/merchant/disputes?"))
        return { json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } };
      if (url.startsWith("/api/v1/merchant/jobs?"))
        return { json: { items: [], pagination: { limit: 100, offset: 0, total: 0 } } };
      return { status: 404, json: {} };
    });
    ui(<MerchantDisputes />);
    expect(await screen.findByText("No disputes in this list.")).toBeInTheDocument();
    expect(await screen.findByText(/No job can take a new dispute/)).toBeInTheDocument();
  });

  it("is reachable from the merchant workspace with a nav entry", async () => {
    mockFetch((url) => {
      if (url === "/api/v1/auth/me") return { json: { authenticated: true, roles: ["merchant"] } };
      if (url.startsWith("/api/v1/merchant/disputes?"))
        return { json: { items: [dispute], pagination: { limit: 20, offset: 0, total: 1 } } };
      if (url.startsWith("/api/v1/merchant/jobs?"))
        return { json: { items: [], pagination: { limit: 100, offset: 0, total: 0 } } };
      return { status: 404, json: {} };
    });
    ui(<MerchantPage page="disputes" />);
    expect(await screen.findByRole("heading", { name: "Disputes" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Disputes/ })).toHaveAttribute(
      "href",
      "/merchant/disputes",
    );
  });
});

describe("customer disputes", () => {
  it("lists and raises disputes through the customer endpoints", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/customer/disputes?"))
        return { json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } };
      if (url.startsWith("/api/v1/customer/bookings?"))
        return {
          json: {
            items: [
              {
                id: "booking-1",
                status: "completed",
                service_name: "Cleaning",
                scheduled_at: "2026-12-15T10:00:00.000Z",
              },
            ],
            pagination: { limit: 100, offset: 0, total: 1 },
          },
        };
      if (url === "/api/v1/customer/bookings/booking-1/disputes" && method === "POST")
        return { status: 201, json: { dispute: { id: "dispute-9", status: "open" } } };
      return { status: 404, json: {} };
    });
    ui(<CustomerDisputes />);
    expect(await screen.findByText("No disputes in this list.")).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText("Booking"), {
      target: { value: "booking-1" },
    });
    fireEvent.change(screen.getByLabelText("What happened?"), {
      target: { value: "The cleaning was left incomplete in two rooms." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.url === "/api/v1/customer/bookings/booking-1/disputes" && call.method === "POST",
        ),
      ).toBe(true),
    );
  });
});

function LocaleProbe() {
  const { locale, setLocale, t } = useFixHub24();
  return (
    <>
      <span data-testid="locale">{locale}</span>
      <span>{t("home")}</span>
      <button onClick={() => setLocale("en-IN")}>English</button>
      <button onClick={() => setLocale("te-IN")}>Telugu</button>
    </>
  );
}

describe("locale profile sync", () => {
  it("adopts the signed-in customer's profile locale and PATCHes toggles", async () => {
    localStorage.removeItem("fixhub24-locale"); // no device preference yet
    document.cookie = "fixhub24_csrf=test-token; path=/";
    mockFetch((url, method) => {
      if (url === "/api/v1/auth/me") return { json: { authenticated: true, roles: ["customer"] } };
      if (url === "/api/v1/profile" && method === "GET")
        return { json: { profile: { id: "c1", email: "a@example.com", locale: "te-IN" } } };
      if (url === "/api/v1/profile" && method === "PATCH")
        return { json: { profile: { locale: "en-IN" } } };
      return { status: 404, json: {} };
    });
    ui(<LocaleProbe />);
    await waitFor(() => expect(screen.getByTestId("locale")).toHaveTextContent("te-IN"));
    expect(screen.getByText("హోమ్")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByTestId("locale")).toHaveTextContent("en-IN");
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.url === "/api/v1/profile" &&
            call.method === "PATCH" &&
            JSON.stringify(call.body) === JSON.stringify({ locale: "en-IN" }),
        ),
      ).toBe(true),
    );
    expect(localStorage.getItem("fixhub24-locale")).toBe("en-IN");
  });

  it("never PATCHes for guests (no session cookie, toggle still works)", async () => {
    mockFetch(() => ({ status: 401, json: {} }));
    ui(<LocaleProbe />);
    fireEvent.click(screen.getByRole("button", { name: "Telugu" }));
    expect(screen.getByTestId("locale")).toHaveTextContent("te-IN");
    await waitFor(() => expect(localStorage.getItem("fixhub24-locale")).toBe("te-IN"));
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
    expect(calls.length).toBe(0);
  });

  it("PATCHes via the generic profile endpoint for merchant accounts too", async () => {
    document.cookie = "fixhub24_csrf=test-token; path=/";
    mockFetch((url) => {
      if (url === "/api/v1/auth/me") return { json: { authenticated: true, roles: ["merchant"] } };
      if (url === "/api/v1/profile") return { json: { profile: { locale: "te-IN" } } };
      return { status: 404, json: {} };
    });
    ui(<LocaleProbe />);
    fireEvent.click(screen.getByRole("button", { name: "Telugu" }));
    expect(screen.getByTestId("locale")).toHaveTextContent("te-IN");
    await waitFor(() => expect(calls.some((call) => call.url === "/api/v1/auth/me")).toBe(true));
    await waitFor(() =>
      expect(calls.some((call) => call.url === "/api/v1/profile" && call.method === "PATCH")).toBe(
        true,
      ),
    );
  });

  it("keeps a stored device choice over a different profile locale", async () => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    document.cookie = "fixhub24_csrf=test-token; path=/";
    mockFetch((url) => {
      if (url === "/api/v1/auth/me") return { json: { authenticated: true, roles: ["customer"] } };
      if (url === "/api/v1/profile")
        return { json: { profile: { id: "c1", email: "a@example.com", locale: "te-IN" } } };
      return { status: 404, json: {} };
    });
    ui(<LocaleProbe />);
    await waitFor(() => expect(calls.some((call) => call.url === "/api/v1/profile")).toBe(true));
    expect(screen.getByTestId("locale")).toHaveTextContent("en-IN");
    expect(localStorage.getItem("fixhub24-locale")).toBe("en-IN");
  });
});

describe("admin settings page", () => {
  it("renders language settings and the real notifications panel", async () => {
    mockFetch((url) => {
      if (url === "/api/v1/auth/me") return { json: { authenticated: true, roles: ["admin"] } };
      if (url.startsWith("/api/v1/notifications?"))
        return {
          json: { items: [], pagination: { limit: 20, offset: 0, total: 0 }, unreadCount: 0 },
        };
      if (url === "/api/v1/notification-preferences")
        return { json: { preferences: { emailEnabled: true, whatsappEnabled: false } } };
      return { status: 404, json: {} };
    });
    ui(<AdminPage page="settings" />);
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Language settings" })).toBeInTheDocument();
    expect(await screen.findByText(/No notifications yet/)).toBeInTheDocument();
    expect(screen.queryByText("Not available yet")).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("group", { name: "Language" })).getByRole("button", {
        name: "తెలుగు",
      }),
    );
    expect(await screen.findByRole("heading", { name: "సెట్టింగ్‌లు" })).toBeInTheDocument();
  });
});

describe("notifications mark all read", () => {
  it("shows the unread count and marks every unread notification read", async () => {
    const notes = [
      { id: "note-1", title: "One", read_at: null, created_at: "2026-12-17T10:00:00.000Z" },
      { id: "note-2", title: "Two", read_at: null, created_at: "2026-12-17T11:00:00.000Z" },
    ];
    const readIds = new Set<string>();
    mockFetch((url, method) => {
      if (url.includes("unreadOnly=true"))
        return {
          json: {
            items: notes.filter((note) => !readIds.has(note.id)),
            pagination: { limit: 100, offset: 0, total: 2 },
            unreadCount: 2 - readIds.size,
          },
        };
      if (url.startsWith("/api/v1/notifications?"))
        return {
          json: {
            items: notes.map((note) => ({
              ...note,
              read_at: readIds.has(note.id) ? "2026-12-17T12:00:00.000Z" : null,
            })),
            pagination: { limit: 20, offset: 0, total: 2 },
            unreadCount: 2 - readIds.size,
          },
        };
      const match = url.match(/^\/api\/v1\/notifications\/(.+)\/read$/);
      if (match && method === "POST") {
        readIds.add(match[1]);
        return { json: {} };
      }
      return { status: 404, json: {} };
    });
    ui(<NotificationsInbox />);
    expect(await screen.findByText("2 Unread")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByText("All notifications marked as read.")).toBeInTheDocument();
    expect(readIds).toEqual(new Set(["note-1", "note-2"]));
    await waitFor(() => expect(screen.queryByText("2 Unread")).not.toBeInTheDocument());
  });
});
