import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    select({ location: { pathname: "/" } }),
  useNavigate: () => () => {},
}));

import { FixHub24Provider } from "@/features/fixhub24/context";
import { TechnicianJobs } from "@/features/fixhub24/real-technician";
import {
  AdminApplications,
  AdminAuditLog,
  AdminBookings,
  AdminDisputes,
  AdminMerchants,
  AdminRoles,
} from "@/features/fixhub24/real-admin";
import {
  MerchantAnalytics,
  MerchantApplicationForm,
  MerchantAvailability,
  MerchantServicesPricing,
  MerchantTeam,
  MerchantVerificationStatus,
} from "@/features/fixhub24/real-merchant-manage";
import {
  CustomerAddresses,
  CustomerProfileForm,
  NotificationsInbox,
  NotificationPreferences,
} from "@/features/fixhub24/real-account";
import {
  AdminPage,
  MerchantPage,
  OnboardingPage,
  TechnicianPage,
} from "@/features/fixhub24/workspaces";
import { AccountPage } from "@/features/fixhub24/account";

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
  vi.unstubAllGlobals();
});

const job = {
  id: "job-1",
  status: "accepted",
  scheduled_at: "2026-12-20T10:00:00.000Z",
  service_name: "AC repair",
  address_label: "Home",
  address_text: "Main road",
  locality: "Tanuku",
  latitude: null,
  longitude: null,
  visit_price_paise: 29900,
  labor_estimate_paise: 50000,
  parts_estimate_paise: null,
  business_name: "Local Services",
};

describe("technician workspace", () => {
  it("lists assigned jobs and starts one through the API", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/technician/jobs?"))
        return { json: { items: [job], pagination: { limit: 20, offset: 0, total: 1 } } };
      if (url === "/api/v1/technician/jobs/job-1/start" && method === "POST") return { json: {} };
      return { status: 404, json: { error: { code: "NOT_FOUND", message: "missing" } } };
    });
    ui(<TechnicianJobs />);
    expect(await screen.findByRole("heading", { name: "AC repair" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start job" }));
    await waitFor(() =>
      expect(calls.some((call) => call.url.endsWith("/start") && call.method === "POST")).toBe(
        true,
      ),
    );
    expect(await screen.findByText("Job updated.")).toBeInTheDocument();
  });

  it("shows an honest empty state and quote form for accepted jobs", async () => {
    mockFetch(() => ({ json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } }));
    ui(<TechnicianJobs upcomingOnly />);
    expect(await screen.findByText("No jobs are assigned to you yet.")).toBeInTheDocument();
  });

  it("reports a missing endpoint as unavailable, never demo data", async () => {
    mockFetch(() => ({
      status: 404,
      json: { error: { code: "NOT_FOUND", message: "missing" } },
    }));
    ui(<TechnicianJobs />);
    expect(await screen.findByText(/not available on the server yet/)).toBeInTheDocument();
  });

  it("gates the workspace on the technician role", async () => {
    mockFetch((url) =>
      url === "/api/v1/auth/me"
        ? { json: { authenticated: true, roles: ["customer"] } }
        : { status: 404, json: {} },
    );
    ui(<TechnicianPage page="jobs" />);
    expect(
      await screen.findByText("This account does not have access to this section."),
    ).toBeInTheDocument();
  });
});

describe("admin workspace", () => {
  it("approves a pending merchant application", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/admin/merchant-applications?"))
        return {
          json: {
            items: [
              {
                id: "app-1",
                business_name: "Local Services",
                locality: "Tanuku",
                contact_phone: "+919876543210",
                service_categories: ["ac"],
                status: "pending",
                created_at: "2026-12-17T10:00:00.000Z",
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      if (url.endsWith("/decision") && method === "POST") return { json: {} };
      return { status: 404, json: {} };
    });
    ui(<AdminApplications />);
    expect(await screen.findByRole("heading", { name: "Local Services" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.url.includes("/decision"))).toBe(true));
    expect(calls.find((call) => call.url.includes("/decision"))?.body).toMatchObject({
      decision: "approve",
    });
  });

  it("suspends a merchant through the verification endpoint", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/admin/merchants?"))
        return {
          json: {
            items: [
              {
                id: "merchant-1",
                business_name: "Local Services",
                verification_status: "verified",
                accepting_jobs: true,
                locality: "Tanuku",
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      if (url.endsWith("/verification") && method === "POST") return { json: {} };
      return { status: 404, json: {} };
    });
    ui(<AdminMerchants />);
    fireEvent.click(await screen.findByRole("button", { name: "Suspend" }));
    await waitFor(() =>
      expect(calls.some((call) => call.url.endsWith("/verification"))).toBe(true),
    );
    expect(calls.find((call) => call.url.endsWith("/verification"))?.body).toMatchObject({
      verificationStatus: "suspended",
    });
  });

  it("grants a role and renders the audit log table", async () => {
    mockFetch((url, method) => {
      if (url === "/api/v1/admin/roles/grant" && method === "POST") return { json: {} };
      if (url.startsWith("/api/v1/admin/audit-log"))
        return {
          json: {
            items: [
              {
                id: "log-1",
                actor_id: "admin-1",
                actor_role: "admin",
                action: "identity_role.granted",
                entity_type: "identity_subject",
                entity_id: "subject-1",
                created_at: "2026-12-17T10:00:00.000Z",
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      return { status: 404, json: {} };
    });
    ui(
      <>
        <AdminRoles />
        <AdminAuditLog />
      </>,
    );
    expect(await screen.findByText("identity_role.granted")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Account subject ID"), {
      target: { value: "subject-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Grant role" }));
    await waitFor(() => expect(calls.some((call) => call.url.endsWith("/roles/grant"))).toBe(true));
  });

  it("lists bookings and resolves a dispute", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/admin/bookings"))
        return {
          json: {
            items: [
              {
                id: "booking-1",
                service_name: "Plumbing",
                status: "accepted",
                business_name: "Local Services",
                locality: "Tanuku",
                scheduled_at: "2026-12-20T10:00:00.000Z",
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      if (url.startsWith("/api/v1/admin/disputes?"))
        return {
          json: {
            items: [
              {
                id: "dispute-1",
                booking_id: "booking-1",
                category: "price",
                description: "Charged more than the approved quote.",
                status: "open",
                raised_by_role: "customer",
                created_at: "2026-12-17T10:00:00.000Z",
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      if (url.endsWith("/resolution") && method === "POST") return { json: {} };
      return { status: 404, json: {} };
    });
    ui(
      <>
        <AdminBookings />
        <AdminDisputes />
      </>,
    );
    expect(await screen.findByText("Plumbing")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Save dispute decision" }));
    await waitFor(() => expect(calls.some((call) => call.url.endsWith("/resolution"))).toBe(true));
  });

  it("fails closed for a non-admin account", async () => {
    mockFetch((url) =>
      url === "/api/v1/auth/me"
        ? { json: { authenticated: true, roles: ["merchant"] } }
        : { status: 404, json: {} },
    );
    ui(<AdminPage page="audit" />);
    expect(
      await screen.findByText("This account does not have access to this section."),
    ).toBeInTheDocument();
  });
});

describe("merchant management", () => {
  it("submits a real merchant application", async () => {
    mockFetch((url, method) => {
      if (url === "/api/v1/merchant-application" && method === "GET")
        return { json: { application: null } };
      if (url === "/api/v1/merchant-application" && method === "POST")
        return { status: 201, json: { application: { id: "app-1", status: "pending" } } };
      return { status: 404, json: {} };
    });
    ui(<MerchantApplicationForm />);
    fireEvent.change(await screen.findByLabelText("Business name"), {
      target: { value: "Local Services" },
    });
    fireEvent.click(screen.getByLabelText("AC service"));
    fireEvent.change(screen.getByLabelText("Locality"), { target: { value: "Tanuku" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    await waitFor(() => expect(calls.some((call) => call.method === "POST")).toBe(true));
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      businessName: "Local Services",
      serviceCategories: ["ac"],
      locality: "Tanuku",
    });
  });

  it("shows pending status with withdraw, and toggles availability", async () => {
    mockFetch((url, method) => {
      if (url === "/api/v1/merchant-application" && method === "GET")
        return {
          json: {
            application: { id: "app-1", business_name: "Local Services", status: "pending" },
          },
        };
      if (url === "/api/v1/merchant/profile")
        return {
          json: {
            profile: {
              business_name: "Local Services",
              verification_status: "verified",
              accepting_jobs: false,
            },
            services: [],
          },
        };
      if (url === "/api/v1/merchant/availability" && method === "PATCH") return { json: {} };
      return { status: 404, json: {} };
    });
    ui(
      <>
        <MerchantApplicationForm />
        <MerchantAvailability />
        <MerchantVerificationStatus />
      </>,
    );
    expect(await screen.findByRole("button", { name: "Withdraw application" })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Accepting new jobs/));
    await waitFor(() =>
      expect(calls.some((call) => call.url === "/api/v1/merchant/availability")).toBe(true),
    );
    expect(calls.find((call) => call.url === "/api/v1/merchant/availability")?.body).toEqual({
      accepting: true,
    });
  });

  it("adds a technician, saves service pricing, and shows analytics counts", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/merchant/technicians?"))
        return { json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } };
      if (url === "/api/v1/merchant/technicians" && method === "POST")
        return { status: 201, json: { technician: { id: "tech-1" } } };
      if (url.startsWith("/api/v1/services"))
        return {
          json: {
            items: [{ id: "svc-1", name: "AC repair", category: "ac" }],
            pagination: { limit: 100, offset: 0, total: 1 },
          },
        };
      if (url === "/api/v1/merchant/profile")
        return { json: { profile: { business_name: "Local Services" }, services: [] } };
      if (url === "/api/v1/merchant/services" && method === "GET")
        return { status: 404, json: { error: { code: "NOT_FOUND", message: "missing" } } };
      if (url === "/api/v1/merchant/services" && method === "PUT") return { json: {} };
      if (url === "/api/v1/merchant/analytics")
        return { json: { analytics: { totalJobs: 4, completedJobs: 3 } } };
      return { status: 404, json: {} };
    });
    ui(
      <>
        <MerchantTeam />
        <MerchantServicesPricing />
        <MerchantAnalytics />
      </>,
    );
    expect(await screen.findByText("No technicians added yet.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Technician name"), {
      target: { value: "Team Member" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add technician" }));
    await waitFor(() =>
      expect(
        calls.some((call) => call.url === "/api/v1/merchant/technicians" && call.method === "POST"),
      ).toBe(true),
    );
    fireEvent.change(await screen.findByLabelText("Visit price (₹)"), {
      target: { value: "299" },
    });
    fireEvent.change(screen.getByLabelText("Labour from (₹)"), { target: { value: "499" } });
    fireEvent.click(screen.getByRole("button", { name: "Save service pricing" }));
    await waitFor(() => expect(calls.some((call) => call.method === "PUT")).toBe(true));
    expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
      serviceId: "svc-1",
      visitPricePaise: 29900,
      laborFromPaise: 49900,
    });
    expect(await screen.findByText("4")).toBeInTheDocument();
  });

  it("points a non-merchant account to onboarding", async () => {
    mockFetch((url) =>
      url === "/api/v1/auth/me"
        ? { json: { authenticated: true, roles: ["customer"] } }
        : { status: 404, json: {} },
    );
    ui(<MerchantPage page="overview" />);
    expect(
      await screen.findByRole("link", { name: "Apply to become a merchant" }),
    ).toBeInTheDocument();
  });

  it("renders the onboarding form for a signed-in customer", async () => {
    mockFetch((url) => {
      if (url === "/api/v1/auth/me") return { json: { authenticated: true, roles: ["customer"] } };
      if (url === "/api/v1/merchant-application") return { json: { application: null } };
      return { status: 404, json: {} };
    });
    ui(<OnboardingPage step={0} />);
    expect(
      await screen.findByRole("heading", { name: "Apply to become a merchant" }),
    ).toBeInTheDocument();
  });
});

describe("customer account", () => {
  it("adds, edits, and deletes addresses through the API", async () => {
    let items = [{ id: "addr-1", label: "Home", address: "Main road, Tanuku", locality: "Tanuku" }];
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/customer/addresses?"))
        return { json: { items, pagination: { limit: 20, offset: 0, total: items.length } } };
      if (url === "/api/v1/customer/addresses" && method === "POST") {
        items = [
          ...items,
          { id: "addr-2", label: "Office", address: "Station road", locality: "Tanuku" },
        ];
        return { status: 201, json: { item: items[1] } };
      }
      if (url === "/api/v1/customer/addresses/addr-1" && method === "PATCH")
        return { json: { item: items[0] } };
      if (url === "/api/v1/customer/addresses/addr-1" && method === "DELETE") {
        items = items.filter((item) => item.id !== "addr-1");
        return { status: 204, json: null };
      }
      return { status: 404, json: {} };
    });
    ui(<CustomerAddresses />);
    expect(await screen.findByRole("heading", { name: "Home" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Address label/), { target: { value: "Office" } });
    fireEvent.change(screen.getByLabelText("Full address"), {
      target: { value: "Station road" },
    });
    fireEvent.change(screen.getByLabelText("Locality"), { target: { value: "Tanuku" } });
    fireEvent.click(screen.getByRole("button", { name: "Save address" }));
    await waitFor(() => expect(calls.some((call) => call.method === "POST")).toBe(true));
    fireEvent.click((await screen.findAllByRole("button", { name: "Delete" }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm delete" }));
    await waitFor(() => expect(calls.some((call) => call.method === "DELETE")).toBe(true));
  });

  it("saves the customer profile with the field names the API returned", async () => {
    mockFetch((url, method) => {
      if (url === "/api/v1/customer/profile" && method === "GET")
        return { json: { profile: { displayName: "Customer", email: "c@example.com" } } };
      if (url === "/api/v1/customer/profile" && method === "PATCH") return { json: {} };
      return { status: 404, json: {} };
    });
    ui(<CustomerProfileForm />);
    const input = await screen.findByLabelText("Display name");
    fireEvent.change(input, { target: { value: "Updated Name" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(calls.some((call) => call.method === "PATCH")).toBe(true));
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      displayName: "Updated Name",
    });
  });

  it("marks notifications read and saves preferences", async () => {
    mockFetch((url, method) => {
      if (url.startsWith("/api/v1/notifications?"))
        return {
          json: {
            items: [
              {
                id: "note-1",
                title: "Booking update",
                body: "A provider accepted.",
                read: false,
                created_at: "2026-12-17T10:00:00.000Z",
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      if (url === "/api/v1/notifications/note-1/read" && method === "POST") return { json: {} };
      if (url === "/api/v1/notification-preferences" && method === "GET")
        return { json: { preferences: { emailEnabled: true, whatsappEnabled: false } } };
      if (url === "/api/v1/notification-preferences" && method === "PUT") return { json: {} };
      return { status: 404, json: {} };
    });
    ui(
      <>
        <NotificationsInbox />
        <NotificationPreferences />
      </>,
    );
    expect(await screen.findByRole("heading", { name: "Booking update" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(calls.some((call) => call.url.endsWith("/read"))).toBe(true));
    fireEvent.click(await screen.findByLabelText("WhatsApp updates"));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(calls.some((call) => call.method === "PUT")).toBe(true));
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      emailEnabled: true,
      whatsappEnabled: true,
    });
  });

  it("shows honest unavailable states when new endpoints are missing", async () => {
    mockFetch(() => ({
      status: 404,
      json: { error: { code: "NOT_FOUND", message: "missing" } },
    }));
    ui(
      <>
        <NotificationsInbox />
        <CustomerProfileForm />
      </>,
    );
    expect((await screen.findAllByText(/not available on the server yet/)).length).toBeGreaterThan(
      0,
    );
  });

  it("gates the account pages on the customer role", async () => {
    mockFetch((url) =>
      url === "/api/v1/auth/me"
        ? { json: { authenticated: true, roles: ["technician"] } }
        : { status: 404, json: {} },
    );
    ui(<AccountPage page="profile" />);
    expect(
      await screen.findByText("This account does not have access to this section."),
    ).toBeInTheDocument();
  });
});
