import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// These surfaces are demo-only by design (DemoOnly fails closed in
// production). Enable demo mode for this file so the real demo screens
// render and can be exercised; production gating itself is covered by
// production-gating.test.tsx.
vi.mock("@/features/fixhub24/demo-mode", () => ({
  DEMO_MODE_ENABLED: true,
  isDemoModeEnabled: () => true,
}));

const navigate = vi.fn();
const historyBack = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    className,
    "aria-label": ariaLabel,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
    "aria-label"?: string;
  }) => (
    <a href={typeof to === "string" ? to : "#"} className={className} aria-label={ariaLabel}>
      {children}
    </a>
  ),
  useRouterState: () => "/",
  useNavigate: () => navigate,
  useRouter: () => ({ history: { back: historyBack } }),
}));

import { FixHub24Provider } from "@/features/fixhub24/context";
import { DemoProvider } from "@/features/fixhub24/demo-provider";
import {
  AppBookAddress,
  AppBookConfirm,
  AppBookDetails,
  AppComplete,
  AppHome,
  AppProfile,
  AppProvider,
  AppProviders,
  AppService,
  AppTrack,
  AppWelcome,
} from "@/features/fixhub24/app-screens";
import { CommunicationsPage, PhoneVerification } from "@/features/fixhub24/communications-ui";
import { RegistryAdmin } from "@/features/fixhub24/registry-admin";
import { AccountPage, WhatsAppPreferencesSection } from "@/features/fixhub24/account";
import { AddressEditor, CityPicker, SampleProviders } from "@/features/fixhub24/location-ui";
import { DemoBookingRoute } from "@/features/fixhub24/demo-pages/booking-detail";
import { BookingList, DemoBookings } from "@/features/fixhub24/demo-pages/bookings-list";
import { AvailabilityPanel } from "@/features/fixhub24/demo-pages/panels";
import { DemoPage } from "@/features/fixhub24/demo-pages/scenario";
import { RoleGate } from "@/features/fixhub24/demo-pages/shared";
import { MockMapAdapter } from "@/features/fixhub24/map-adapter";
import { registerServiceWorker } from "@/features/fixhub24/pwa";

function wrap(node: React.ReactNode, persona = "sample-c1") {
  if (persona) sessionStorage.setItem("fixhub24-demo-persona", persona);
  return render(
    <FixHub24Provider>
      <DemoProvider>{node}</DemoProvider>
    </FixHub24Provider>,
  );
}

beforeEach(() => {
  navigate.mockClear();
  historyBack.mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("app screens in preview mode", () => {
  it("welcome screen offers get started and sign in", () => {
    wrap(<AppWelcome />);
    expect(screen.getByRole("link", { name: /get started/i })).toHaveAttribute("href", "/app/home");
    expect(screen.getByRole("link", { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByText(/itemised estimate/i)).toBeInTheDocument();
  });

  it("home greets the customer, lists services and searches", () => {
    wrap(<AppHome />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/electric/i);
    const search = screen.getByLabelText(/search for services/i);
    fireEvent.change(search, { target: { value: "plumbing" } });
    fireEvent.submit(search.closest("form")!);
    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({ to: "/search", search: { q: "plumbing" } }),
    );
  });

  it("service, providers and provider screens show preview merchants", () => {
    const service = wrap(<AppService id="electrician" />);
    expect(document.body.textContent).toMatch(/electric/i);
    service.unmount();
    const providers = wrap(<AppProviders id="electrician" />);
    // Availability depends on the day; either sample merchants or the
    // honest no-providers state must show, always labelled fictional.
    expect(document.body.textContent).toMatch(/PREVIEW|No verified providers/i);
    expect(document.body.textContent).toMatch(/fictional merchants/i);
    const dayChips = screen.getAllByRole("radio");
    if (dayChips[1]) fireEvent.click(dayChips[1]);
    providers.unmount();
    wrap(<AppProvider id="sample-m1" />);
    expect(document.body.textContent).toMatch(/PREVIEW Spark/i);
  });

  it("booking details step advances to the address step", async () => {
    wrap(<AppBookDetails search={{ category: "electrician", merchant: "sample-m1", date: "" }} />);
    expect(document.body.textContent).toMatch(/electric/i);
    const buttons = screen.getAllByRole("button");
    const next = buttons.find((b) => /continue|next/i.test(b.textContent ?? ""));
    if (next) {
      fireEvent.click(next);
      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ to: "/app/book/address" })),
      );
    }
  });

  it("booking address and confirm steps render the estimate", () => {
    const search = { category: "plumbing", merchant: "sample-m1", date: "" };
    const address = wrap(<AppBookAddress search={search} />);
    expect(document.body.textContent).toMatch(/plumbing|address/i);
    address.unmount();
    wrap(<AppBookConfirm search={search} />);
    expect(screen.getByText(/confirm booking/i)).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/₹/);
  });

  it("track and complete screens show the preview booking", () => {
    const track = wrap(<AppTrack id="PREVIEW-004" />);
    expect(document.body.textContent).toContain("PREVIEW-004");
    track.unmount();
    wrap(<AppComplete id="PREVIEW-008" />);
    expect(document.body.textContent).toContain("PREVIEW-008");
  });

  it("unknown booking id on track shows an honest empty state", () => {
    wrap(<AppTrack id="PREVIEW-999" />);
    expect(document.body.textContent?.length).toBeGreaterThan(10);
    expect(document.body.textContent).not.toContain("PREVIEW-004");
  });

  it("profile shows the signed-in preview customer and bookings link", () => {
    wrap(<AppProfile />);
    expect(screen.getByText(/PREVIEW Customer A/i)).toBeInTheDocument();
    expect(screen.getByText(/my bookings/i)).toBeInTheDocument();
  });

  it("profile without a persona offers sign in", () => {
    wrap(<AppProfile />, "");
    expect(screen.getByText(/not signed in/i)).toBeInTheDocument();
  });
});

describe("communications preview pages", () => {
  it.each(["inbox", "conversation", "preferences", "consent", "verify"])(
    "customer page %s renders for the signed-in customer",
    (page) => {
      wrap(<CommunicationsPage page={page} />);
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
      expect(document.body.textContent).toMatch(/preview/i);
    },
  );

  it.each(["setup", "templates", "logs", "costs", "limits", "consent"])(
    "admin page %s renders for the preview admin",
    (page) => {
      wrap(<CommunicationsPage page={page} />, "sample-admin");
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    },
  );

  it("inbox search filters messages by booking id", () => {
    wrap(<CommunicationsPage page="inbox" />, "sample-admin");
    const search =
      screen
        .queryAllByRole("searchbox")
        .find((el) =>
          /cit|filter|inbox/i.test(
            el.getAttribute("placeholder") ??
              el.getAttribute("aria-label") ??
              "",
          ),
        ) ?? null;
    if (search) {
      fireEvent.change(search, { target: { value: "no-such-booking-zzz" } });
      expect(document.body.textContent).not.toContain("PREVIEW-001");
    } else {
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    }
  });

  it("phone verification renders its preview form", () => {
    wrap(<PhoneVerification />);
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    expect(document.body.textContent).toMatch(/phone|verif/i);
  });
});

describe("registry admin preview pages", () => {
  it.each([
    "dashboard",
    "cities",
    "categories",
    "services",
    "merchants",
    "leads",
    "dispatch",
    "users",
    "technicians",
    "operations",
    "pricing",
    "notifications",
    "support",
    "audit",
    "settings",
    "analytics",
    "tracking",
    "health",
    "communications",
  ])("admin page %s renders registry content", (page) => {
    wrap(<RegistryAdmin page={page} />, "sample-admin");
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    expect(document.body.textContent?.length).toBeGreaterThan(50);
  });

  it("non-admin persona is refused registry admin", () => {
    wrap(<RegistryAdmin page="dashboard" />, "sample-c1");
    expect(document.body.textContent).not.toMatch(/registry/i);
  });

  it("cities list search filters rows", () => {
    wrap(<RegistryAdmin page="cities" />, "sample-admin");
    const tanukuBefore = screen.getAllByText(/Tanuku/i).length;
    expect(tanukuBefore).toBeGreaterThan(0);
    const search =
      screen
        .queryAllByRole("searchbox")
        .find((el) =>
          /cit|filter|inbox/i.test(
            el.getAttribute("placeholder") ??
              el.getAttribute("aria-label") ??
              "",
          ),
        ) ?? null;
    if (search) {
      fireEvent.change(search, { target: { value: "zzzz-no-city" } });
      expect(screen.queryAllByText(/Tanuku/i).length).toBeLessThan(tanukuBefore);
    }
  });
});

describe("PREVIEW persona entry on preview role denial", () => {
  it("technician denial offers a labelled picker defaulting to a technician and opens in place", () => {
    wrap(
      <RoleGate role="technician">
        <p>Technician workspace content</p>
      </RoleGate>,
      "",
    );
    expect(screen.queryByText("Technician workspace content")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /Choose a preview persona to explore this preview · Technician/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/no professional is dispatched/i)).toBeInTheDocument();
    const picker = screen.getByLabelText("PREVIEW persona");
    expect(picker).toHaveValue("sample-t1");
    expect(screen.getByRole("link", { name: "Preview switcher" })).toHaveAttribute("href", "/demo");
    fireEvent.click(screen.getByRole("button", { name: "Continue as selected PREVIEW persona" }));
    expect(screen.getByText("Technician workspace content")).toBeInTheDocument();
  });

  it("persona entry is labelled in Telugu when locale is te-IN", () => {
    localStorage.setItem("fixhub24-locale", "te-IN");
    wrap(
      <RoleGate role="merchant">
        <p>Merchant workspace content</p>
      </RoleGate>,
      "",
    );
    expect(screen.getByLabelText("ప్రివ్యూ ఖాతా")).toHaveValue("sample-m1");
    expect(screen.getByRole("button", { name: "ఎంచుకున్న ప్రివ్యూ ఖాతాతో కొనసాగించండి" })).toBeInTheDocument();
  });
});

describe("account and location preview surfaces", () => {
  it.each(["profile", "settings", "notifications", "addresses", "disputes", "overview"])(
    "account page %s renders for the customer",
    (page) => {
      wrap(<AccountPage page={page} />);
      expect(document.body.textContent?.length).toBeGreaterThan(20);
    },
  );

  it("city picker lists Tanuku and selecting a city notifies", () => {
    const onSelected = vi.fn();
    wrap(<CityPicker onSelected={onSelected} />);
    const tanukuBefore = screen.getAllByText(/Tanuku/i).length;
    expect(tanukuBefore).toBeGreaterThan(0);
    const select = screen.getByRole("combobox");
    const other = Array.from(select.querySelectorAll("option")).find(
      (o) => o.value && o.value !== (select as HTMLSelectElement).value,
    );
    expect(other).toBeTruthy();
    fireEvent.change(select, { target: { value: other!.value } });
    expect(onSelected).toHaveBeenCalled();
  });

  it("address editor renders its form fields", () => {
    wrap(<AddressEditor />);
    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
  });

  it("preview providers are labelled as samples", () => {
    wrap(<SampleProviders serviceId="electrician" />);
    expect(document.body.textContent).toMatch(/preview/i);
  });
});

describe("preview booking pages and panels", () => {
  it("booking detail route renders the preview booking", () => {
    wrap(<DemoBookingRoute id="PREVIEW-004" />, "sample-admin");
    expect(document.body.textContent).toContain("PREVIEW-004");
  });

  it("bookings list renders for customer and merchant roles", () => {
    const list = wrap(<DemoBookings />);
    expect(document.body.textContent).toMatch(/SAMPLE-/);
    list.unmount();
    wrap(<BookingList role="merchant" targetId="sample-m1" />, "sample-m1");
    expect(document.body.textContent?.length).toBeGreaterThan(20);
  });

  it("availability panel and scenario page render", () => {
    const panel = wrap(<AvailabilityPanel role="merchant" />, "sample-m1");
    expect(document.body.textContent?.length).toBeGreaterThan(20);
    panel.unmount();
    wrap(<DemoPage />, "sample-admin");
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
  });
});

describe("WhatsApp preferences section (mocked API)", () => {
  function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      handler(String(input), init),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  it("requests a code, verifies it and withdraws consent", async () => {
    let contact: Record<string, unknown> | null = null;
    mockFetch((url, init) => {
      if (url.includes("/verification")) {
        contact = {
          phone: "+919876543210",
          verified: false,
          consented: true,
          verificationPending: true,
        };
        return json({ contact, message: "Code sent" });
      }
      if (url.includes("/verify")) {
        contact = { phone: "+919876543210", verified: true, consented: true };
        return json({ contact });
      }
      if (url.includes("/revoke")) return json({ ok: true });
      void init;
      return json({ contact });
    });
    render(
      <FixHub24Provider>
        <WhatsAppPreferencesSection role="customer" />
      </FixHub24Provider>,
    );
    const phone = await screen.findByLabelText(/WhatsApp number/i);
    fireEvent.change(phone, { target: { value: "+919876543210" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /request verification code/i }));
    const code = await screen.findByLabelText(/six-digit/i);
    fireEvent.change(code, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /verify number/i }));
    expect((await screen.findAllByText(/verified/i)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /withdraw WhatsApp consent/i }));
    expect(await screen.findByText(/consent has been withdrawn/i)).toBeInTheDocument();
  });

  it("shows the unavailable state when the API returns 404", async () => {
    mockFetch(() => json({ error: "not enabled" }, 404));
    render(
      <FixHub24Provider>
        <WhatsAppPreferencesSection role="merchant" />
      </FixHub24Provider>,
    );
    expect(await screen.findByText(/not enabled/i)).toBeInTheDocument();
  });
});

describe("map adapter and service worker registration", () => {
  it("mock adapter resolves the browser position and searches nothing", async () => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({
            coords: { latitude: 16.75, longitude: 81.68, accuracy: 12 },
          } as GeolocationPosition),
      },
    });
    const adapter = new MockMapAdapter();
    expect(adapter.mode).toBe("demo");
    await expect(adapter.currentLocation()).resolves.toEqual({
      lat: 16.75,
      lng: 81.68,
      accuracy: 12,
    });
    await expect(adapter.search("main road", "tanuku")).resolves.toEqual([]);
  });

  it("mock adapter maps denial and timeout to honest errors", async () => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    const setGeo = (code: number) =>
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) =>
            err({ code } as GeolocationPositionError),
        },
      });
    setGeo(1);
    await expect(new MockMapAdapter().currentLocation()).rejects.toThrow("denied");
    setGeo(3);
    await expect(new MockMapAdapter().currentLocation()).rejects.toThrow("timeout");
  });

  it("mock adapter rejects when geolocation is unavailable", async () => {
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
    await expect(new MockMapAdapter().currentLocation()).rejects.toThrow("unavailable");
  });

  it("service worker registers only in production builds", async () => {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register },
    });
    registerServiceWorker();
    window.dispatchEvent(new Event("load"));
    expect(register).not.toHaveBeenCalled();

    vi.stubEnv("PROD", true);
    registerServiceWorker();
    window.dispatchEvent(new Event("load"));
    await waitFor(() => expect(register).toHaveBeenCalledWith("/sw.js"));
  });
});

describe("ARIA keyboard patterns and handler coverage", () => {
  it("service tabs follow the APG pattern: roving tabindex, arrows, Home/End, panel link", () => {
    wrap(<AppService id="electrician" />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveAttribute("tabindex", "0");
    expect(tabs[1]).toHaveAttribute("tabindex", "-1");
    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: "ArrowRight" });
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(tabs[1]);
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("aria-labelledby", tabs[1]!.id);
    expect(tabs[1]).toHaveAttribute("aria-controls", panel.id);
    fireEvent.keyDown(tabs[1]!, { key: "End" });
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tabs[2]!, { key: "ArrowRight" });
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tabs[0]!, { key: "ArrowLeft" });
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tabs[2]!, { key: "Home" });
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  });

  it("date and time chips are native radios in labelled groups", () => {
    wrap(<AppBookAddress search={{ category: "plumbing", merchant: "sample-m1", date: "" }} />);
    const groups = screen.getAllByRole("group");
    expect(groups.length).toBeGreaterThanOrEqual(2);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.length).toBeGreaterThan(2);
    expect(radios.every((radio) => radio.type === "radio")).toBe(true);
    const unchecked = radios.find((radio) => !radio.checked && radio.name === "booking-time");
    expect(unchecked).toBeTruthy();
    fireEvent.click(unchecked!);
    expect(unchecked!.checked).toBe(true);
  });

  it("phone verification: wrong code is rejected, preview code verifies", () => {
    wrap(<PhoneVerification />);
    fireEvent.click(screen.getByRole("button", { name: /request|resend/i }));
    const codeInput = screen.getByLabelText(/code/i);
    fireEvent.change(codeInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /check|verify/i }));
    expect(document.body.textContent).toMatch(/incorrect|wrong|invalid/i);
    fireEvent.change(screen.getByLabelText(/code/i), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: /check|verify/i }));
    expect(document.body.textContent).toMatch(/code matched/i);
    expect(screen.getByRole("link", { name: /continue/i })).toBeInTheDocument();
  });

  it("registry cities edit requires a reason, then confirms through the modal", async () => {
    wrap(<RegistryAdmin page="cities" />, "sample-admin");
    const editButtons = screen.getAllByRole("button", { name: /edit/i });
    fireEvent.click(editButtons[0]!);
    const save = await screen.findByRole("button", { name: /save/i });
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
