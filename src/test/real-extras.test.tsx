import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FixHub24Provider } from "@/features/fixhub24/context";
import {
  AdminCsvExportsPanel,
  DataExportPanel,
  MerchantEarningsPanel,
  ProviderProfilesPanel,
  RebookButton,
} from "@/features/fixhub24/real-extras";

vi.mock("@/features/fixhub24/api-client", () => ({
  apiRequest: vi.fn(async (path: string) => {
    if (path.startsWith("/api/v1/providers"))
      return {
        items: [{ id: "m1", businessName: "Verified Co", rating: { average: null, count: 0 } }],
      };
    if (path.startsWith("/api/v1/merchant/earnings"))
      return { items: [], totals: { entries: 0, grossPaise: 0 } };
    return { items: [] };
  }),
}));

describe("real extras panels", () => {
  afterEach(() => cleanup());
  it("renders export, rebook, providers honest rating, earnings, csv", async () => {
    render(
      <FixHub24Provider>
        <DataExportPanel />
        <RebookButton bookingId="b1" status="completed" />
        <ProviderProfilesPanel />
        <MerchantEarningsPanel />
        <AdminCsvExportsPanel />
      </FixHub24Provider>,
    );
    expect(screen.getAllByText(/Download my data/).length).toBeGreaterThan(0);
    expect(screen.getByText("Book again")).toBeTruthy();
    expect(await screen.findByText("Verified Co")).toBeTruthy();
    expect(screen.getByText("No ratings yet")).toBeTruthy();
    expect(await screen.findByText(/No cash-confirmed jobs yet/)).toBeTruthy();
    expect(screen.getAllByText(/bookings CSV/i).length).toBeGreaterThan(0);
  });
  it("hides rebook for active bookings", () => {
    render(
      <FixHub24Provider>
        <RebookButton bookingId="b2" status="offered" />
      </FixHub24Provider>,
    );
    expect(screen.queryByText("Book again")).toBeNull();
  });
});
