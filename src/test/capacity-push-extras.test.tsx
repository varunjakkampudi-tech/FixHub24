import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("@/features/fixhub24/api-client", () => ({
  apiRequest: mocks.request,
  resolveApiSession: vi.fn(async () => ({ mode: "guest" })),
  ApiError: class ApiError extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message);
      this.name = "ApiError";
    }
  },
}));

import { CapacitySettings } from "@/features/fixhub24/capacity-settings";
import { FixHub24Provider } from "@/features/fixhub24/context";
import { PushSettingsPanel, urlBase64ToUint8Array } from "@/features/fixhub24/push-settings";
import {
  AdminCsvExportsPanel,
  DataExportPanel,
  FavouritesPanel,
  MerchantEarningsPanel,
  ProviderProfilesPanel,
  RebookButton,
} from "@/features/fixhub24/real-extras";
import { ApiError } from "@/features/fixhub24/api-client";

type RequestOptions = { method?: string; body?: string; headers?: Record<string, string> };

function renderInProvider(node: ReactNode) {
  return render(<FixHub24Provider>{node}</FixHub24Provider>);
}

/** Route the mocked apiRequest by "METHOD path" and fail on anything unexpected. */
function routeApi(routes: Record<string, (path: string, options?: RequestOptions) => unknown>) {
  mocks.request.mockImplementation(async (path: string, options?: RequestOptions) => {
    const handler = routes[`${options?.method ?? "GET"} ${path}`] ?? routes[path];
    if (!handler) throw new Error(`Unexpected API call: ${options?.method ?? "GET"} ${path}`);
    return handler(path, options);
  });
}

function callsTo(path: string, method = "GET") {
  return mocks.request.mock.calls.filter(
    ([calledPath, options]) =>
      calledPath === path && ((options as RequestOptions | undefined)?.method ?? "GET") === method,
  );
}

/** Capture anchor downloads instead of letting jsdom navigate. */
function captureDownloads() {
  const clicks: { href: string; rel: string }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ href: this.href, rel: this.rel });
  });
  return clicks;
}

afterEach(() => {
  cleanup();
  mocks.request.mockReset();
  delete (window as { PushManager?: unknown }).PushManager;
  delete (window as { Notification?: unknown }).Notification;
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

/* ------------------------------------------------------------------ */
/* CapacitySettings                                                    */
/* ------------------------------------------------------------------ */

const capacityPayload = (overrides: Record<string, unknown> = {}) => ({
  capacity: {
    maxConcurrentBookings: 3,
    maxDailyBookings: 10,
    activeBookings: 1,
    dayBookings: 4,
    remainingConcurrent: 2,
    remainingDaily: 6,
    hasCapacity: true,
    ...overrides,
  },
});

describe("CapacitySettings", () => {
  it("shows loading, then usage and the loaded limits in the inputs", async () => {
    let resolveLoad: (value: unknown) => void = () => undefined;
    mocks.request.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );
    renderInProvider(<CapacitySettings />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your capacity…");
    expect(screen.getByRole("heading", { name: "Booking capacity" })).toBeTruthy();

    await act(async () => resolveLoad(capacityPayload()));
    expect(
      await screen.findByText("Now: 1 of 3 active bookings · 4 of 10 bookings today."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Bookings at the same time")).toHaveValue(3);
    expect(screen.getByLabelText("Bookings per day")).toHaveValue(10);
    expect(screen.queryByText(/at full capacity/)).toBeNull();
    expect(callsTo("/api/v1/merchant/capacity")).toHaveLength(1);
  });

  it("warns when the merchant is at full capacity", async () => {
    routeApi({
      "/api/v1/merchant/capacity": () =>
        capacityPayload({ activeBookings: 3, remainingConcurrent: 0, hasCapacity: false }),
    });
    renderInProvider(<CapacitySettings />);
    expect(await screen.findByText(/You are at full capacity/)).toBeTruthy();
    expect(screen.getByText("Now: 3 of 3 active bookings · 4 of 10 bookings today.")).toBeTruthy();
  });

  it("saves edited limits with PATCH and mirrors the saved response", async () => {
    routeApi({
      "/api/v1/merchant/capacity": (_path, options) =>
        options?.method === "PATCH"
          ? capacityPayload({ maxConcurrentBookings: 5, maxDailyBookings: 20, dayBookings: 4 })
          : capacityPayload(),
    });
    renderInProvider(<CapacitySettings />);
    const concurrent = await screen.findByLabelText("Bookings at the same time");
    fireEvent.change(concurrent, { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Bookings per day"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save capacity" }));

    expect(await screen.findByText("Capacity saved.")).toBeTruthy();
    const patch = callsTo("/api/v1/merchant/capacity", "PATCH");
    expect(patch).toHaveLength(1);
    expect(JSON.parse((patch[0][1] as RequestOptions).body ?? "{}")).toEqual({
      maxConcurrentBookings: 5,
      maxDailyBookings: 20,
    });
    expect(screen.getByLabelText("Bookings at the same time")).toHaveValue(5);
    expect(screen.getByText("Now: 1 of 5 active bookings · 4 of 20 bookings today.")).toBeTruthy();
  });

  it("disables the form while saving", async () => {
    let resolveSave: (value: unknown) => void = () => undefined;
    mocks.request.mockImplementation(async (_path: string, options?: RequestOptions) => {
      if (options?.method === "PATCH")
        return new Promise((resolve) => {
          resolveSave = resolve;
        });
      return capacityPayload();
    });
    renderInProvider(<CapacitySettings />);
    await screen.findByLabelText("Bookings at the same time");
    fireEvent.click(screen.getByRole("button", { name: "Save capacity" }));

    const saving = await screen.findByRole("button", { name: "Saving…" });
    expect(saving).toBeDisabled();
    expect(screen.getByLabelText("Bookings at the same time")).toBeDisabled();
    expect(screen.getByLabelText("Bookings per day")).toBeDisabled();

    await act(async () => resolveSave(capacityPayload()));
    expect(await screen.findByText("Capacity saved.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save capacity" })).not.toBeDisabled();
  });

  it.each([
    ["zero concurrent", "0", "10"],
    ["concurrent above the limit", "51", "60"],
    ["daily above the limit", "3", "201"],
    ["fractional concurrent", "2.5", "10"],
    ["empty daily", "3", ""],
  ])("rejects %s without calling the API", async (_label, concurrent, daily) => {
    routeApi({ "/api/v1/merchant/capacity": () => capacityPayload() });
    renderInProvider(<CapacitySettings />);
    fireEvent.change(await screen.findByLabelText("Bookings at the same time"), {
      target: { value: concurrent },
    });
    fireEvent.change(screen.getByLabelText("Bookings per day"), { target: { value: daily } });
    // Submit directly: native constraint validation would block some of
    // these in a browser before the component's own validation can run.
    fireEvent.submit(screen.getByRole("button", { name: "Save capacity" }).closest("form")!);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter whole numbers within the shown ranges.",
    );
    expect(callsTo("/api/v1/merchant/capacity", "PATCH")).toHaveLength(0);
  });

  it("rejects a daily limit below the concurrent limit", async () => {
    routeApi({ "/api/v1/merchant/capacity": () => capacityPayload() });
    renderInProvider(<CapacitySettings />);
    fireEvent.change(await screen.findByLabelText("Bookings at the same time"), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByLabelText("Bookings per day"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save capacity" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bookings per day cannot be less than bookings at the same time.",
    );
    expect(callsTo("/api/v1/merchant/capacity", "PATCH")).toHaveLength(0);
  });

  it("keeps the edits and shows an error when saving fails", async () => {
    routeApi({
      "/api/v1/merchant/capacity": (_path, options) => {
        if (options?.method === "PATCH") throw new Error("server down");
        return capacityPayload();
      },
    });
    renderInProvider(<CapacitySettings />);
    fireEvent.change(await screen.findByLabelText("Bookings at the same time"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save capacity" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your capacity. Try again.",
    );
    expect(screen.getByLabelText("Bookings at the same time")).toHaveValue(7);
    expect(screen.queryByText("Capacity saved.")).toBeNull();
  });

  it("treats a malformed save response as a save error", async () => {
    routeApi({
      "/api/v1/merchant/capacity": (_path, options) =>
        options?.method === "PATCH"
          ? { capacity: { maxConcurrentBookings: "3" } }
          : capacityPayload(),
    });
    renderInProvider(<CapacitySettings />);
    await screen.findByLabelText("Bookings at the same time");
    fireEvent.click(screen.getByRole("button", { name: "Save capacity" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your capacity. Try again.",
    );
  });

  it("shows a load error and recovers on retry", async () => {
    let attempts = 0;
    mocks.request.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return capacityPayload();
    });
    renderInProvider(<CapacitySettings />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load your capacity. Try again.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByLabelText("Bookings at the same time")).toHaveValue(3);
    expect(attempts).toBe(2);
  });

  it.each([
    ["null body", null],
    ["missing capacity", {}],
    ["capacity not an object", { capacity: 3 }],
    ["missing numeric fields", { capacity: { maxConcurrentBookings: 3 } }],
  ])("shows the load error for a malformed response (%s)", async (_label, body) => {
    routeApi({ "/api/v1/merchant/capacity": () => body });
    renderInProvider(<CapacitySettings />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load your capacity. Try again.",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("renders Telugu copy when the locale is te-IN", async () => {
    localStorage.setItem("fixhub24-locale", "te-IN");
    routeApi({
      "/api/v1/merchant/capacity": () => capacityPayload({ hasCapacity: false }),
    });
    renderInProvider(<CapacitySettings />);
    expect(await screen.findByRole("heading", { name: "బుకింగ్ సామర్థ్యం" })).toBeTruthy();
    expect(screen.getByText("ప్రస్తుతం: 3లో 1 క్రియాశీల బుకింగ్‌లు · ఈరోజు 10లో 4 బుకింగ్‌లు.")).toBeTruthy();
    expect(screen.getByLabelText("ఒకే సమయంలో బుకింగ్‌లు")).toHaveValue(3);
    expect(screen.getByRole("button", { name: "సామర్థ్యాన్ని సేవ్ చేయండి" })).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* PushSettingsPanel                                                   */
/* ------------------------------------------------------------------ */

// Base64url for bytes [1, 2, 3, 4]; the panel must decode it for subscribe().
const VAPID_KEY = "AQIDBA";
const VAPID_BYTES = [1, 2, 3, 4];

type FakeSubscription = {
  endpoint: string;
  options: { applicationServerKey: ArrayBuffer | null };
  toJSON: () => Record<string, unknown>;
  unsubscribe: ReturnType<typeof vi.fn>;
};

function fakeSubscription(
  endpoint = "https://push.example/sub-1",
  keyBytes: number[] | null = VAPID_BYTES,
): FakeSubscription {
  return {
    endpoint,
    options: {
      applicationServerKey: keyBytes ? new Uint8Array(keyBytes).buffer : null,
    },
    toJSON: () => ({ endpoint, keys: { p256dh: "key", auth: "auth" } }),
    unsubscribe: vi.fn(async () => true),
  };
}

function fakeRegistration(subscription: FakeSubscription | null = null) {
  const pushManager = {
    getSubscription: vi.fn(async () => subscription),
    subscribe: vi.fn(
      async (_options: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) =>
        fakeSubscription("https://push.example/sub-new"),
    ),
  };
  return {
    registration: { active: {}, pushManager },
    pushManager,
  };
}

function stubPushBrowser({
  permission = "default" as NotificationPermission,
  requestPermission = vi.fn(async () => "granted" as NotificationPermission),
  registration = null as unknown,
  ready = undefined as Promise<unknown> | undefined,
} = {}) {
  Object.defineProperty(window, "PushManager", { configurable: true, value: class {} });
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission, requestPermission },
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: vi.fn(async () => registration),
      ready: ready ?? Promise.resolve(registration),
    },
  });
  return { requestPermission };
}

function pushStatusRoute(
  overrides: Record<string, (path: string, options?: RequestOptions) => unknown> = {},
) {
  routeApi({
    "/api/v1/push/status": () => ({ enabled: true, publicKey: VAPID_KEY }),
    "/api/v1/push/subscriptions": () => ({}),
    ...overrides,
  });
}

describe("urlBase64ToUint8Array", () => {
  it.each([
    ["AQIDBA", [1, 2, 3, 4]],
    ["-_8", [251, 255]],
    ["_w", [255]],
    ["AQ", [1]],
    ["", []],
  ])("decodes %s", (input, expected) => {
    expect(Array.from(urlBase64ToUint8Array(input))).toEqual(expected);
  });
});

describe("PushSettingsPanel", () => {
  it("reports unsupported browsers instead of checking forever", async () => {
    // No PushManager / Notification / serviceWorker stubs at all.
    renderInProvider(<PushSettingsPanel />);
    expect(
      await screen.findByText("This browser does not support push notifications."),
    ).toBeTruthy();
    expect(screen.queryByText("Checking push notifications…")).toBeNull();
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it.each([
    ["push disabled on the server", () => ({ enabled: false, publicKey: VAPID_KEY })],
    ["missing public key", () => ({ enabled: true })],
    ["empty public key", () => ({ enabled: true, publicKey: "" })],
  ])("reports unavailable when %s", async (_label, status) => {
    const { registration } = fakeRegistration();
    stubPushBrowser({ registration });
    routeApi({ "/api/v1/push/status": status });
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByText("Push notifications are not available yet.")).toBeTruthy();
  });

  it("reports unavailable on a 503 PUSH_DISABLED response", async () => {
    const { registration } = fakeRegistration();
    stubPushBrowser({ registration });
    routeApi({
      "/api/v1/push/status": () => {
        throw new ApiError(503, "PUSH_DISABLED", "Push is not configured");
      },
    });
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByText("Push notifications are not available yet.")).toBeTruthy();
  });

  it("shows an error with retry when the status check fails, then recovers", async () => {
    const { registration } = fakeRegistration();
    stubPushBrowser({ registration });
    let attempts = 0;
    mocks.request.mockImplementation(async (path: string) => {
      if (path !== "/api/v1/push/status") throw new Error(`Unexpected ${path}`);
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return { enabled: true, publicKey: VAPID_KEY };
    });
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Push notifications are off for this device.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("reports not-ready without an active worker and recovers on retry", async () => {
    const { registration } = fakeRegistration();
    stubPushBrowser({ registration: null, ready: Promise.resolve(null) });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByText(/not ready on this device yet/)).toBeTruthy();

    // Worker becomes active; retry should reach the ready state.
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: vi.fn(async () => registration),
        ready: Promise.resolve(registration),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("waits for the ready worker when registration has no active worker yet", async () => {
    const { registration } = fakeRegistration(fakeSubscription());
    stubPushBrowser({
      registration: { active: null, pushManager: registration.pushManager },
      ready: Promise.resolve(registration),
    });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByText("Push notifications are on for this device.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeTruthy();
  });

  it("turns on: asks permission, subscribes with the VAPID key, saves server-side", async () => {
    const { registration, pushManager } = fakeRegistration(null);
    const { requestPermission } = stubPushBrowser({ registration });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));

    expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    const subscribeOptions = pushManager.subscribe.mock.calls[0][0];
    expect(subscribeOptions.userVisibleOnly).toBe(true);
    expect(Array.from(subscribeOptions.applicationServerKey)).toEqual(VAPID_BYTES);
    const posts = callsTo("/api/v1/push/subscriptions", "POST");
    expect(posts).toHaveLength(1);
    expect(JSON.parse((posts[0][1] as RequestOptions).body ?? "{}")).toEqual({
      endpoint: "https://push.example/sub-new",
      keys: { p256dh: "key", auth: "auth" },
    });
    expect(
      screen.getAllByText("Push notifications are on for this device.").length,
    ).toBeGreaterThan(0);
  });

  it("reuses an existing subscription created under the same VAPID key", async () => {
    const existing = fakeSubscription();
    const { registration, pushManager } = fakeRegistration(null);
    // Load sees no subscription (panel offers Turn on); by the time
    // turnOn re-checks, a same-key subscription is present and reused.
    pushManager.getSubscription.mockResolvedValueOnce(null).mockResolvedValue(existing as never);
    stubPushBrowser({ registration, permission: "granted" });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));

    expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(existing.unsubscribe).not.toHaveBeenCalled();
    expect(callsTo("/api/v1/push/subscriptions", "DELETE")).toHaveLength(0);
    const posts = callsTo("/api/v1/push/subscriptions", "POST");
    expect(posts).toHaveLength(1);
    expect(JSON.parse((posts[0][1] as RequestOptions).body ?? "{}")).toEqual({
      endpoint: existing.endpoint,
      keys: { p256dh: "key", auth: "auth" },
    });
  });

  it.each([
    ["a different VAPID key", [9, 9, 9]],
    ["no recorded VAPID key", null],
  ])("replaces a stale subscription with %s when turning on", async (_label, keyBytes) => {
    const stale = fakeSubscription("https://push.example/stale", keyBytes);
    const { registration, pushManager } = fakeRegistration(null);
    // Load must see no subscription (panel offers Turn on), but by the
    // time turnOn re-checks, the stale subscription is present.
    pushManager.getSubscription.mockResolvedValueOnce(null).mockResolvedValue(stale as never);
    stubPushBrowser({ registration });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));

    expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
    const deletes = callsTo("/api/v1/push/subscriptions", "DELETE");
    expect(deletes).toHaveLength(1);
    expect(JSON.parse((deletes[0][1] as RequestOptions).body ?? "{}")).toEqual({
      endpoint: "https://push.example/stale",
    });
    expect(stale.unsubscribe).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    expect(callsTo("/api/v1/push/subscriptions", "POST")).toHaveLength(1);
  });

  it("shows the blocked message when permission is refused", async () => {
    const { registration, pushManager } = fakeRegistration(null);
    stubPushBrowser({
      registration,
      requestPermission: vi.fn(async () => "denied" as NotificationPermission),
    });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));

    // Both the action error and the denied-permission alert show this copy.
    expect(
      (await screen.findAllByText(/Notifications are blocked for this site/)).length,
    ).toBeGreaterThan(0);
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(callsTo("/api/v1/push/subscriptions", "POST")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("warns up front when permission is already denied", async () => {
    const { registration } = fakeRegistration(null);
    stubPushBrowser({ registration, permission: "denied" });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByText(/Notifications are blocked for this site/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("rolls back the browser subscription when the server rejects it (401)", async () => {
    const created = fakeSubscription("https://push.example/sub-new");
    const { registration, pushManager } = fakeRegistration(null);
    pushManager.subscribe.mockResolvedValue(created as never);
    stubPushBrowser({ registration });
    pushStatusRoute({
      "/api/v1/push/subscriptions": () => {
        throw new ApiError(401, "UNAUTHORIZED", "Sign in required");
      },
    });
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));

    expect(await screen.findByText("Sign in to turn on push notifications.")).toBeTruthy();
    expect(created.unsubscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("shows a generic error when subscribing fails", async () => {
    const { registration, pushManager } = fakeRegistration(null);
    pushManager.subscribe.mockRejectedValue(new Error("push service down"));
    stubPushBrowser({ registration });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
  });

  it("disables the button while turning on", async () => {
    const { registration } = fakeRegistration(null);
    let grantPermission: (value: NotificationPermission) => void = () => undefined;
    stubPushBrowser({
      registration,
      requestPermission: vi.fn(
        () =>
          new Promise<NotificationPermission>((resolve) => {
            grantPermission = resolve;
          }),
      ),
    });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    const working = await screen.findByRole("button", { name: "Please wait…" });
    expect(working).toBeDisabled();
    await act(async () => grantPermission("granted"));
    expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
  });

  it("turns off: deletes server-side first, then unsubscribes locally", async () => {
    const existing = fakeSubscription();
    const { registration } = fakeRegistration(existing);
    stubPushBrowser({ registration, permission: "granted" });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));

    expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
    const deletes = callsTo("/api/v1/push/subscriptions", "DELETE");
    expect(deletes).toHaveLength(1);
    expect(JSON.parse((deletes[0][1] as RequestOptions).body ?? "{}")).toEqual({
      endpoint: existing.endpoint,
    });
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByText("Push notifications are off for this device.").length,
    ).toBeGreaterThan(0);
  });

  it("keeps the local subscription when the server delete fails", async () => {
    const existing = fakeSubscription();
    const { registration } = fakeRegistration(existing);
    stubPushBrowser({ registration, permission: "granted" });
    pushStatusRoute({
      "/api/v1/push/subscriptions": () => {
        throw new Error("server down");
      },
    });
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
    expect(existing.unsubscribe).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeTruthy();
  });

  it("turns off cleanly when the subscription already disappeared", async () => {
    const existing = fakeSubscription();
    const { registration, pushManager } = fakeRegistration(existing);
    pushManager.getSubscription.mockResolvedValueOnce(existing as never).mockResolvedValue(null);
    stubPushBrowser({ registration, permission: "granted" });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));

    expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
    expect(callsTo("/api/v1/push/subscriptions", "DELETE")).toHaveLength(0);
  });

  it("renders Telugu copy when the locale is te-IN", async () => {
    localStorage.setItem("fixhub24-locale", "te-IN");
    const { registration } = fakeRegistration(null);
    stubPushBrowser({ registration });
    pushStatusRoute();
    renderInProvider(<PushSettingsPanel />);
    expect(await screen.findByRole("heading", { name: "పుష్ నోటిఫికేషన్‌లు" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "ఆన్ చేయండి" })).toBeTruthy();
    expect(screen.getByText("ఈ పరికరంలో పుష్ నోటిఫికేషన్‌లు ఆఫ్‌లో ఉన్నాయి.")).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* real-extras panels                                                  */
/* ------------------------------------------------------------------ */

describe("DataExportPanel", () => {
  it("downloads the customer data export", () => {
    const clicks = captureDownloads();
    renderInProvider(<DataExportPanel />);
    expect(screen.getByRole("heading", { name: "Download my data" })).toBeTruthy();
    expect(screen.getByText(/Profile, addresses, bookings/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));
    expect(clicks).toHaveLength(1);
    expect(clicks[0].href).toMatch(/\/api\/v1\/customer\/data-export$/);
    expect(clicks[0].rel).toBe("noopener");
    // The temporary anchor is removed after the click.
    expect(document.querySelector('a[href$="/api/v1/customer/data-export"]')).toBeNull();
  });
});

describe("RebookButton", () => {
  it.each(["completed", "cancelled"])("rebooks a %s booking", async (status) => {
    routeApi({ "/api/v1/customer/bookings/b%201%2Fx/rebook": () => ({}) });
    renderInProvider(<RebookButton bookingId="b 1/x" status={status} />);
    fireEvent.click(screen.getByRole("button", { name: "Book again" }));

    expect(await screen.findByText("New request created.")).toBeTruthy();
    const posts = callsTo("/api/v1/customer/bookings/b%201%2Fx/rebook", "POST");
    expect(posts).toHaveLength(1);
    const options = posts[0][1] as RequestOptions;
    expect(options.body).toBe("{}");
    expect(options.headers?.["Idempotency-Key"]).toMatch(/^rebook-b 1\/x-\d+$/);
  });

  it.each(["offered", "confirmed", "in_progress", "disputed"])(
    "is hidden for a %s booking",
    (status) => {
      renderInProvider(<RebookButton bookingId="b1" status={status} />);
      expect(screen.queryByRole("button", { name: "Book again" })).toBeNull();
    },
  );

  it("disables while the rebook request is in flight", async () => {
    let resolveRebook: (value: unknown) => void = () => undefined;
    mocks.request.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRebook = resolve;
        }),
    );
    renderInProvider(<RebookButton bookingId="b1" status="completed" />);
    fireEvent.click(screen.getByRole("button", { name: "Book again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Book again" })).toBeDisabled());
    await act(async () => resolveRebook({}));
    expect(await screen.findByText("New request created.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Book again" })).not.toBeDisabled();
  });

  it.each([
    ["a 404", new ApiError(404, "NOT_FOUND", "gone"), /not available on the server yet/],
    ["a 403", new ApiError(403, "ROLE_REQUIRED", "nope"), /does not have access/],
    ["a server message", new Error("Booking cannot be rebooked"), /Booking cannot be rebooked/],
  ])("shows an honest error on %s", async (_label, failure, expected) => {
    mocks.request.mockRejectedValue(failure);
    renderInProvider(<RebookButton bookingId="b1" status="completed" />);
    fireEvent.click(screen.getByRole("button", { name: "Book again" }));
    expect(await screen.findByText(expected)).toBeTruthy();
    expect(screen.queryByText("New request created.")).toBeNull();
  });
});

describe("FavouritesPanel", () => {
  const merchantPath = "/api/v1/customer/favourites?kind=merchant&limit=50&offset=0";
  const servicePath = "/api/v1/customer/favourites?kind=service&limit=50&offset=0";

  it("shows loading, then the empty state", async () => {
    let resolveMerchants: (value: unknown) => void = () => undefined;
    mocks.request.mockImplementation(async (path: string) => {
      if (path === merchantPath)
        return new Promise((resolve) => {
          resolveMerchants = resolve;
        });
      return { items: [] };
    });
    renderInProvider(<FavouritesPanel />);
    expect(screen.getByRole("heading", { name: "Saved providers & services" })).toBeTruthy();
    expect(screen.getByText("Loading…")).toBeTruthy();
    await act(async () => resolveMerchants({ items: [] }));
    expect(await screen.findByText("Nothing saved yet.")).toBeTruthy();
  });

  it("lists saved merchants and services with name/id fallbacks", async () => {
    routeApi({
      [merchantPath]: () => ({
        items: [
          { merchantId: "m1", businessName: "Bright Electric" },
          { id: "m2", name: "Fallback Name Co" },
        ],
      }),
      [servicePath]: () => ({ items: [{ serviceId: "s1", name: "AC repair" }] }),
    });
    renderInProvider(<FavouritesPanel />);
    expect(await screen.findByText("Bright Electric")).toBeTruthy();
    expect(screen.getByText("Fallback Name Co")).toBeTruthy();
    expect(screen.getByText("AC repair")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(3);
  });

  it("removes a merchant favourite and reloads both lists", async () => {
    let removed = false;
    mocks.request.mockImplementation(async (path: string, options?: RequestOptions) => {
      if (options?.method === "DELETE") {
        removed = true;
        return {};
      }
      if (path === merchantPath)
        return { items: removed ? [] : [{ merchantId: "m 1", businessName: "Bright Electric" }] };
      if (path === servicePath) return { items: [] };
      throw new Error(`Unexpected ${path}`);
    });
    renderInProvider(<FavouritesPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));

    expect(await screen.findByText("Nothing saved yet.")).toBeTruthy();
    expect(callsTo("/api/v1/customer/favourites/merchants/m%201", "DELETE")).toHaveLength(1);
    expect(callsTo(merchantPath)).toHaveLength(2);
    expect(callsTo(servicePath)).toHaveLength(2);
  });

  it("removes a service favourite", async () => {
    let removed = false;
    mocks.request.mockImplementation(async (path: string, options?: RequestOptions) => {
      if (options?.method === "DELETE") {
        removed = true;
        return {};
      }
      if (path === servicePath)
        return { items: removed ? [] : [{ id: "s9", name: "Plumbing visit" }] };
      if (path === merchantPath) return { items: [] };
      throw new Error(`Unexpected ${path}`);
    });
    renderInProvider(<FavouritesPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Nothing saved yet.")).toBeTruthy();
    expect(callsTo("/api/v1/customer/favourites/services/s9", "DELETE")).toHaveLength(1);
  });

  it("keeps the list and shows an error when removal fails", async () => {
    mocks.request.mockImplementation(async (path: string, options?: RequestOptions) => {
      if (options?.method === "DELETE") throw new ApiError(403, "ROLE_REQUIRED", "no access");
      if (path === merchantPath)
        return { items: [{ merchantId: "m1", businessName: "Bright Electric" }] };
      return { items: [] };
    });
    renderInProvider(<FavouritesPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/does not have access/)).toBeTruthy();
    expect(screen.getByText("Bright Electric")).toBeTruthy();
  });

  it("shows a load error and recovers on retry (either list)", async () => {
    let serviceAttempts = 0;
    mocks.request.mockImplementation(async (path: string) => {
      if (path === servicePath) {
        serviceAttempts += 1;
        if (serviceAttempts === 1) throw new Error("offline");
        return { items: [{ serviceId: "s1", name: "AC repair" }] };
      }
      return { items: [] };
    });
    renderInProvider(<FavouritesPanel />);
    expect(await screen.findByText("offline")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("AC repair")).toBeTruthy();
    expect(serviceAttempts).toBe(2);
  });
});

describe("ProviderProfilesPanel", () => {
  const providersPath = "/api/v1/providers?limit=24&offset=0";

  it("shows ratings only when real reviews exist", async () => {
    routeApi({
      [providersPath]: () => ({
        providers: [
          { id: "p1", businessName: "Rated Co", rating: { average: 4.46, count: 12 } },
          { id: "p2", businessName: "Unrated Co", rating: { average: null, count: 0 } },
          { id: "p3", businessName: "Zero Review Co", rating: { average: 5, count: 0 } },
          { id: "p4", businessName: "No Rating Field Co" },
        ],
      }),
    });
    renderInProvider(<ProviderProfilesPanel />);
    expect(await screen.findByText("Rated Co")).toBeTruthy();
    expect(screen.getByText("★ 4.5 (12)")).toBeTruthy();
    expect(screen.getAllByText("No ratings yet")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "Verified local providers" })).toBeTruthy();
  });

  it("shows the empty state", async () => {
    routeApi({ [providersPath]: () => ({ items: [] }) });
    renderInProvider(<ProviderProfilesPanel />);
    expect(await screen.findByText(/No verified providers yet/)).toBeTruthy();
  });

  it("shows a load error and recovers on retry", async () => {
    let attempts = 0;
    mocks.request.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) throw new ApiError(404, "NOT_FOUND", "gone");
      return { items: [{ id: "p1", businessName: "Rated Co", rating: { average: 4, count: 2 } }] };
    });
    renderInProvider(<ProviderProfilesPanel />);
    expect(await screen.findByText(/not available on the server yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("★ 4.0 (2)")).toBeTruthy();
  });
});

describe("MerchantEarningsPanel", () => {
  const earningsPath = "/api/v1/merchant/earnings?limit=50&offset=0";

  it("renders totals and per-booking amounts in rupees", async () => {
    routeApi({
      [earningsPath]: () => ({
        items: [
          { bookingId: "b1", serviceName: "Fan repair", netPaise: 100000 },
          { bookingId: "b2", grossPaise: 50050 },
          { bookingId: "b3", serviceName: "Odd amount", netPaise: "not-a-number" },
        ],
        totals: { grossPaise: 123456, entries: 7 },
      }),
    });
    renderInProvider(<MerchantEarningsPanel />);
    expect(await screen.findByText("Fan repair")).toBeTruthy();
    expect(screen.getByText("₹1,234.56 · 7")).toBeTruthy();
    expect(screen.getByText("₹1,000")).toBeTruthy();
    expect(screen.getByText("b2")).toBeTruthy();
    expect(screen.getByText("₹500.5")).toBeTruthy();
    expect(screen.getByText("₹0")).toBeTruthy();
  });

  it("falls back to the item count when totals have no entry count", async () => {
    routeApi({
      [earningsPath]: () => ({
        items: [{ bookingId: "b1", serviceName: "Fan repair", netPaise: 25000 }],
        totals: { grossPaise: 25000 },
      }),
    });
    renderInProvider(<MerchantEarningsPanel />);
    expect(await screen.findByText("₹250 · 1")).toBeTruthy();
  });

  it("shows the empty state and still offers CSV downloads", async () => {
    const clicks = captureDownloads();
    routeApi({ [earningsPath]: () => ({ items: [], totals: { entries: 0, grossPaise: 0 } }) });
    renderInProvider(<MerchantEarningsPanel />);
    expect(await screen.findByText("No cash-confirmed jobs yet.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Bookings CSV" }));
    expect(clicks.map((click) => click.href)).toEqual([
      expect.stringMatching(/\/api\/v1\/merchant\/exports\/earnings\.csv$/),
      expect.stringMatching(/\/api\/v1\/merchant\/exports\/bookings\.csv$/),
    ]);
  });

  it("shows a load error and recovers on retry", async () => {
    let attempts = 0;
    mocks.request.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return { items: [], totals: { entries: 0, grossPaise: 0 } };
    });
    renderInProvider(<MerchantEarningsPanel />);
    expect(await screen.findByText("offline")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No cash-confirmed jobs yet.")).toBeTruthy();
  });
});

describe("AdminCsvExportsPanel", () => {
  it("downloads every admin dataset", () => {
    const clicks = captureDownloads();
    renderInProvider(<AdminCsvExportsPanel />);
    expect(screen.getByRole("heading", { name: "CSV exports" })).toBeTruthy();
    for (const label of ["Bookings CSV", "Merchants CSV", "Disputes CSV", "Audit log CSV"])
      fireEvent.click(screen.getByRole("button", { name: label }));
    expect(clicks.map((click) => click.href)).toEqual([
      expect.stringMatching(/\/api\/v1\/admin\/exports\/bookings\.csv$/),
      expect.stringMatching(/\/api\/v1\/admin\/exports\/merchants\.csv$/),
      expect.stringMatching(/\/api\/v1\/admin\/exports\/disputes\.csv$/),
      expect.stringMatching(/\/api\/v1\/admin\/exports\/audit-log\.csv$/),
    ]);
  });
});
