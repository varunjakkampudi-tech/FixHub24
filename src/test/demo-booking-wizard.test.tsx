import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Demo-only wizard: enable demo mode for this file so resolveApiSessionMode
// returns "demo" and the real DemoBookingPage renders. Production gating
// (fail-closed, no demo fallback) is covered by production-gating.test.tsx.
vi.mock("@/features/fixhub24/demo-mode", () => ({
  DEMO_MODE_ENABLED: true,
  isDemoModeEnabled: () => true,
}));

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    className,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
  }) => (
    <a href={typeof to === "string" ? to : "#"} className={className}>
      {children}
    </a>
  ),
  useRouterState: () => "/customer/book/new",
  useNavigate: () => navigate,
  useRouter: () => ({ history: { back: vi.fn() } }),
}));

import { BookingHistory, BookingPage, SubmittedPage } from "@/features/fixhub24/booking";
import { FixHub24Provider } from "@/features/fixhub24/context";
import { DemoProvider } from "@/features/fixhub24/demo-provider";
import { AddressEditor } from "@/features/fixhub24/location-ui";

function tree(node: React.ReactNode) {
  return (
    <FixHub24Provider>
      <DemoProvider>{node}</DemoProvider>
    </FixHub24Provider>
  );
}

function wrap(node: React.ReactNode, persona = "sample-c1") {
  if (persona) sessionStorage.setItem("fixhub24-demo-persona", persona);
  return render(tree(node));
}

function isoDate(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toLocaleDateString("en-CA");
}

/** Load the preview address, consent, and save it inside the embedded editor. */
async function saveSampleAddress() {
  fireEvent.click(screen.getByRole("button", { name: /load preview address/i }));
  fireEvent.click(screen.getByRole("checkbox", { name: /i confirm this preview address/i }));
  fireEvent.click(screen.getByRole("button", { name: /save preview address/i }));
  expect(await screen.findByRole("button", { name: /use this address/i })).toBeInTheDocument();
}

beforeEach(() => {
  navigate.mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("preview booking wizard steps", () => {
  it("step 0 selects a service, prices it, and navigates back and forward", async () => {
    wrap(<BookingPage step={0} />);
    const service = await screen.findByLabelText(/^service$/i);
    expect(screen.getByText(/step 1 of 5/i)).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/₹/);

    fireEvent.change(service, { target: { value: "plumbing" } });
    expect(service).toHaveValue("plumbing");
    expect(screen.getAllByText(/plumbing/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /^back$/i }));
    expect(navigate).toHaveBeenCalledWith({ to: "/services" });

    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/customer/book/details" }));
  });

  it("step 1 requires problem details before continuing", async () => {
    const view = wrap(<BookingPage step={1} />);
    const problem = await screen.findByLabelText(/what needs attention/i);

    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    expect(await screen.findByText(/complete this field/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.change(problem, { target: { value: "PREVIEW leaking tap under the sink" } });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/customer/book/photos" }));

    // Draft survives moving to the next wizard step in the same session.
    view.rerender(tree(<BookingPage step={1} />));
    expect(screen.getByLabelText(/what needs attention/i)).toHaveValue(
      "PREVIEW leaking tap under the sink",
    );
  });

  it("step 2 validates photo type/count, lists valid photos, and removes them", async () => {
    wrap(<BookingPage step={2} />);
    const input = (await screen.findByLabelText(/add photos/i)) as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(["notes"], "notes.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText(/up to 3 image files/i)).toBeInTheDocument();
    expect(screen.queryByText("notes.txt")).not.toBeInTheDocument();

    fireEvent.change(input, {
      target: {
        files: [1, 2, 3, 4].map((n) => new File(["x"], `photo-${n}.jpg`, { type: "image/jpeg" })),
      },
    });
    expect(await screen.findByText(/up to 3 image files/i)).toBeInTheDocument();
    expect(screen.queryByText("photo-1.jpg")).not.toBeInTheDocument();

    fireEvent.change(input, {
      target: {
        files: [
          new File(["x"], "tap-front.jpg", { type: "image/jpeg" }),
          new File(["y"], "tap-side.png", { type: "image/png" }),
        ],
      },
    });
    expect(await screen.findByText("tap-front.jpg")).toBeInTheDocument();
    expect(screen.getByText("tap-side.png")).toBeInTheDocument();
    expect(screen.queryByText(/up to 3 image files/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /remove tap-front\.jpg/i }));
    expect(screen.queryByText("tap-front.jpg")).not.toBeInTheDocument();
    expect(screen.getByText("tap-side.png")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/customer/book/schedule" }));
  });

  it("step 3 requires a confirmed address and a non-past date, then accepts a slot", async () => {
    wrap(<BookingPage step={3} />);
    expect(await screen.findByLabelText(/preferred date/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    expect(await screen.findByText(/complete this field/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    await saveSampleAddress();

    fireEvent.change(screen.getByLabelText(/preferred date/i), {
      target: { value: isoDate(-1) },
    });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    expect(await screen.findByText(/today or a later date/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/preferred date/i), {
      target: { value: isoDate(2) },
    });
    const afternoon = screen.getByRole("button", { name: /afternoon/i });
    fireEvent.click(afternoon);
    expect(afternoon).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/customer/book/review" }));
  });

  it("step 4 blocks submit without consent, then submits the completed request", async () => {
    const view = wrap(<BookingPage step={1} />);
    fireEvent.change(await screen.findByLabelText(/what needs attention/i), {
      target: { value: "PREVIEW ceiling fan not rotating" },
    });

    view.rerender(tree(<BookingPage step={3} />));
    await saveSampleAddress();
    fireEvent.change(screen.getByLabelText(/preferred date/i), {
      target: { value: isoDate(3) },
    });

    view.rerender(tree(<BookingPage step={4} />));
    expect(
      await screen.findByRole("heading", { name: /review your request/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/ceiling fan not rotating/i)).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/PREVIEW 1/);

    fireEvent.click(screen.getByRole("button", { name: /submit preview request/i }));
    expect(
      await screen.findByText(/please acknowledge this before continuing/i),
    ).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    const consent = screen
      .getAllByRole("checkbox")
      .find((box) => /preview/i.test(box.closest("label")?.textContent ?? ""));
    expect(consent).toBeTruthy();
    fireEvent.click(consent!);
    fireEvent.click(screen.getByRole("button", { name: /submit preview request/i }));

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "/customer/bookings/$id",
          params: { id: expect.stringMatching(/\S+/) },
        }),
      ),
    );
  });

  it("step 4 with consent but an incomplete draft still refuses to submit", async () => {
    wrap(<BookingPage step={4} />);
    expect(
      await screen.findByRole("heading", { name: /review your request/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/not selected/i).length).toBeGreaterThan(0);

    const consent = screen
      .getAllByRole("checkbox")
      .find((box) => /preview/i.test(box.closest("label")?.textContent ?? ""));
    fireEvent.click(consent!);
    fireEvent.click(screen.getByRole("button", { name: /submit preview request/i }));

    expect(await screen.findByText(/complete this field/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("a merchant persona cannot use the customer booking wizard", async () => {
    wrap(<BookingPage step={0} />, "sample-m1");
    // Role denial now offers the labelled preview-persona entry in place.
    expect(
      await screen.findByRole("heading", { name: /Choose a preview persona/ }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("PREVIEW persona")).toHaveValue("sample-c1");
    expect(screen.queryByLabelText(/^service$/i)).not.toBeInTheDocument();
  });

  it("booking history and submitted page render preview content", async () => {
    const view = wrap(<BookingHistory />);
    expect((await screen.findAllByText(/PREVIEW-00/)).length).toBeGreaterThan(0);
    view.unmount();

    wrap(<SubmittedPage />);
    expect(screen.getByRole("link", { name: /view preview booking/i })).toBeInTheDocument();
    expect(screen.getByText(/nothing has been sent to a provider/i)).toBeInTheDocument();
  });
});

describe("address editor behaviour", () => {
  it("searches localities, rejects an incomplete save, and saves a labelled address", async () => {
    wrap(<AddressEditor />);

    // Consent alone is not enough: empty fields fail validation honestly.
    fireEvent.click(screen.getByRole("checkbox", { name: /i confirm this preview address/i }));
    fireEvent.click(screen.getByRole("button", { name: /save preview address/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/complete all address fields/i);

    // Locality search offers matching demo localities and applies the pick.
    fireEvent.change(screen.getByLabelText(/search preview landmark/i), {
      target: { value: "velpur" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /preview · velpur/i }));
    expect(screen.getByLabelText(/^landmark/i)).toHaveValue("PREVIEW Velpur");
    expect(screen.getByLabelText(/latitude/i)).not.toHaveValue(null);

    fireEvent.click(screen.getByRole("button", { name: /load preview address/i }));
    expect(screen.getByLabelText(/house \/ flat/i)).toHaveValue("PREVIEW 1");
    expect(screen.getByLabelText(/pin code/i)).toHaveValue("534211");

    fireEvent.change(screen.getByLabelText(/service instructions/i), {
      target: { value: "PREVIEW call on arrival" },
    });
    const labelSelect = screen
      .getAllByRole("combobox")
      .find((el) => (el as HTMLSelectElement).value === "Home");
    expect(labelSelect).toBeTruthy();
    fireEvent.change(labelSelect!, { target: { value: "Work" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /preferred address/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /i confirm this preview address/i }));
    fireEvent.click(screen.getByRole("button", { name: /save preview address/i }));

    expect(await screen.findByRole("button", { name: /use this address/i })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Work\s*★/);
  });

  it("uses, edits, and deletes a saved address with confirmation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    wrap(<AddressEditor embedded />);
    await saveSampleAddress();

    fireEvent.click(screen.getByRole("button", { name: /use this address/i }));
    expect(document.body.textContent).toMatch(/✓/);

    // Declining the delete confirmation keeps the address.
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /use this address/i })).toBeInTheDocument();

    // Editing reloads the saved fields for re-confirmation.
    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    expect(screen.getByLabelText(/house \/ flat/i)).toHaveValue("PREVIEW 1");
    fireEvent.change(screen.getByLabelText(/house \/ flat/i), {
      target: { value: "PREVIEW 2" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /i confirm this preview address/i }));
    fireEvent.click(screen.getByRole("button", { name: /save preview address/i }));
    expect(await screen.findByText(/PREVIEW 2/)).toBeInTheDocument();

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /use this address/i })).not.toBeInTheDocument(),
    );
  });

  it("manual map pin and locality change set preview coordinates", () => {
    wrap(<AddressEditor embedded />);

    fireEvent.click(screen.getByRole("button", { name: /preview manual pin/i }));
    expect(screen.getByLabelText(/latitude/i)).toHaveValue(16.75);
    expect(screen.getByLabelText(/longitude/i)).toHaveValue(81.68);

    const locality = screen.getByLabelText(/^locality/i);
    const other = Array.from(locality.querySelectorAll("option")).find(
      (option) => option.value && option.value !== (locality as HTMLSelectElement).value,
    );
    expect(other).toBeTruthy();
    fireEvent.change(locality, { target: { value: other!.value } });
    expect(locality).toHaveValue(other!.value);
    expect(screen.getByLabelText(/latitude/i)).not.toHaveValue(16.75);
  });

  it("GPS success shows accuracy and requires GPS-specific consent to save", async () => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) =>
          success({
            coords: { latitude: 16.75, longitude: 81.68, accuracy: 12 },
          } as GeolocationPosition),
      },
    });
    wrap(<AddressEditor embedded />);

    fireEvent.click(screen.getByRole("button", { name: /load preview address/i }));
    fireEvent.click(screen.getByRole("button", { name: /use my current location/i }));

    expect(await screen.findByText(/approximate accuracy/i)).toHaveTextContent("12");
    expect(screen.getByRole("alert")).toHaveTextContent(/gps is approximate/i);

    fireEvent.click(screen.getByRole("checkbox", { name: /gps coordinates/i }));
    fireEvent.click(screen.getByRole("button", { name: /save gps location in preview/i }));
    expect(await screen.findByRole("button", { name: /use this address/i })).toBeInTheDocument();
  });

  it("GPS denial falls back to manual preview entry with an honest message", async () => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, failure: PositionErrorCallback) =>
          failure({ code: 1 } as GeolocationPositionError),
      },
    });
    wrap(<AddressEditor embedded />);

    fireEvent.click(screen.getByRole("button", { name: /use my current location/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/permission denied/i);
    // Manual entry remains available after denial.
    expect(screen.getByRole("button", { name: /load preview address/i })).toBeEnabled();
  });
});
