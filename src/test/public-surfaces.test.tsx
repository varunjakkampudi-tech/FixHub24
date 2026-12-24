import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  useRouterState: () => "/",
  useNavigate: () => vi.fn(),
}));

import { FixHub24Provider } from "@/features/fixhub24/context";
import { DemoProvider } from "@/features/fixhub24/demo-provider";
import { HomePage } from "@/features/fixhub24/home";
import { ServicesPage } from "@/features/fixhub24/services";
import { AuthPage, FAQ, PublicPage } from "@/features/fixhub24/public";
import { RegistryAdmin } from "@/features/fixhub24/registry-admin";
import {
  AuditPanel,
  DemoAuth,
  DemoNotifications,
  DemoOnboarding,
  PricingPanel,
} from "@/features/fixhub24/demo-pages";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function wrap(node: React.ReactNode, demo = false) {
  return render(
    <FixHub24Provider>{demo ? <DemoProvider>{node}</DemoProvider> : node}</FixHub24Provider>,
  );
}

describe("public surfaces render production content", () => {
  it("home page shows service categories and booking entry", () => {
    wrap(<HomePage />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText(/electrician/i).length).toBeGreaterThan(0);
  });

  it("services catalogue lists categories and filters by search", () => {
    wrap(<ServicesPage />);
    expect(screen.getAllByText(/plumbing/i).length).toBeGreaterThan(0);
    const search = screen.getByPlaceholderText("What do you need fixed?");
    fireEvent.change(search, { target: { value: "zzzz-no-match" } });
    fireEvent.submit(search.closest("form")!);
    expect(screen.queryByText(/plumbing/i)).not.toBeInTheDocument();
  });

  it.each([
    ["leak", /plumbing/i],
    ["plumber", /plumbing/i],
    ["air conditioner", /ac service/i],
    ["fridge", /appliances/i],
    ["washing machine", /appliances/i],
  ])("services search matches synonyms/descriptions: %s", (query, expected) => {
    wrap(<ServicesPage query={query} />);
    expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
  });

  it("services category and unknown category states render", () => {
    const { unmount } = wrap(<ServicesPage category="electrician" />);
    expect(screen.getAllByText(/electrician/i).length).toBeGreaterThan(0);
    unmount();
    wrap(<ServicesPage category="does-not-exist" />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it.each([
    "about",
    "accessibility",
    "contact",
    "cookies",
    "download",
    "how-it-works",
    "pricing",
    "safety",
    "service-areas",
    "service-unavailable",
    "terms",
    "privacy",
    "unknown-page",
  ])("public page %s renders a heading", (page) => {
    wrap(<PublicPage page={page} />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("faq and auth pages render", async () => {
    const { unmount } = wrap(<FAQ />);
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
    unmount();
    wrap(<AuthPage mode="sign-in" />);
    // Auth screens are lazy-loaded for bundle splitting; wait for the chunk.
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

describe("preview surfaces render inside the preview provider", () => {
  it("registry admin dashboard and sections render", () => {
    const { unmount } = wrap(<RegistryAdmin page="dashboard" />, true);
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    unmount();
    for (const page of ["merchants", "leads", "users", "pricing", "settings", "audit"]) {
      const view = wrap(<RegistryAdmin page={page} />, true);
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
      view.unmount();
    }
  });

  it("preview auth, notifications, pricing, audit and onboarding render", () => {
    const views = [wrap(<DemoAuth mode="sign-in" />, true)];
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    views[0].unmount();
    for (const node of [
      <DemoNotifications key="n" />,
      <PricingPanel key="p" />,
      <AuditPanel key="a" />,
      <DemoOnboarding key="o" step={0} />,
      <DemoOnboarding key="o2" step={2} />,
    ]) {
      const view = wrap(node, true);
      expect(document.body.textContent?.length).toBeGreaterThan(20);
      view.unmount();
    }
  });
});

import { BookingHistory, BookingPage, SubmittedPage } from "@/features/fixhub24/booking";
import { MatchingPage, RecoveryPage } from "@/features/fixhub24/recovery";
import { CommunicationsPage, PhoneVerification } from "@/features/fixhub24/communications-ui";
import { AddressEditor, CityPicker, SampleProviders } from "@/features/fixhub24/location-ui";

describe("booking, recovery, communications and location surfaces", () => {
  it("booking wizard steps and history render in preview", () => {
    for (const step of [0, 1, 2, 3]) {
      const view = wrap(<BookingPage step={step} />, true);
      expect(document.body.textContent?.length).toBeGreaterThan(20);
      view.unmount();
    }
    for (const node of [
      <BookingHistory key="h" />,
      <BookingHistory key="hd" detail />,
      <SubmittedPage key="s" />,
    ]) {
      const view = wrap(node, true);
      expect(document.body.textContent?.length).toBeGreaterThan(10);
      view.unmount();
    }
  });

  it("recovery and matching states render honest copy", () => {
    for (const mode of ["server-error", "offline", "maintenance", "unknown"]) {
      const view = wrap(<RecoveryPage mode={mode} />);
      expect(document.body.textContent?.length).toBeGreaterThan(10);
      view.unmount();
    }
    for (const assignment of [false, true]) {
      const view = wrap(<MatchingPage assignment={assignment} />, true);
      expect(document.body.textContent?.length).toBeGreaterThan(10);
      view.unmount();
    }
  });

  it("communications pages render in preview", () => {
    for (const page of ["inbox", "verify", "consent", "preferences", "conversation"]) {
      const view = wrap(<CommunicationsPage page={page} />, true);
      expect(document.body.textContent?.length).toBeGreaterThan(10);
      view.unmount();
    }
    const view = wrap(<PhoneVerification />, true);
    expect(document.body.textContent?.length).toBeGreaterThan(10);
    view.unmount();
  });

  it("location picker, address editor and preview providers render in preview", () => {
    for (const node of [
      <CityPicker key="c" />,
      <AddressEditor key="a" />,
      <AddressEditor key="ae" embedded />,
      <SampleProviders key="sp" serviceId="electrician" />,
    ]) {
      const view = wrap(node, true);
      expect(document.body.textContent?.length).toBeGreaterThan(5);
      view.unmount();
    }
  });
});

import { DemoRolePage, DemoBookings, DemoPage } from "@/features/fixhub24/demo-pages";
import { AppShell, TaxDisclosure } from "@/features/fixhub24/app-screens";
import { DemoControls, rolePath } from "@/features/fixhub24/demo-controls";
import { DemoOperationsAnalytics } from "@/features/fixhub24/demo-operations-analytics";
import { calculate, initialPolicy } from "@/features/fixhub24/demo-model";

describe("role, app-shell and demo-control surfaces", () => {
  it("preview role pages render for every role", () => {
    for (const role of ["customer", "merchant", "technician", "admin"] as const) {
      for (const page of ["overview", "bookings", "settings"]) {
        const view = wrap(<DemoRolePage role={role} page={page} />, true);
        expect(document.body.textContent?.length).toBeGreaterThan(10);
        view.unmount();
      }
    }
    const view = wrap(<DemoBookings />, true);
    expect(document.body.textContent?.length).toBeGreaterThan(10);
    view.unmount();
    const page = wrap(<DemoPage />, true);
    expect(document.body.textContent?.length).toBeGreaterThan(10);
    page.unmount();
  });

  it("app shell and tax disclosure render both locales", () => {
    const price = calculate(initialPolicy.plumbing);
    for (const locale of ["en-IN", "te-IN"] as const) {
      const view = wrap(
        <AppShell>
          <TaxDisclosure price={price} locale={locale} />
        </AppShell>,
        true,
      );
      expect(document.body.textContent?.length).toBeGreaterThan(5);
      view.unmount();
    }
  });

  it("preview controls and operations analytics render", () => {
    expect(rolePath("customer")).toContain("customer");
    const view = wrap(<DemoControls />, true);
    expect(document.body.textContent?.length).toBeGreaterThan(5);
    view.unmount();
    const analytics = wrap(
      <DemoOperationsAnalytics bookings={[]} merchants={[]} locale="en-IN" />,
      true,
    );
    expect(document.body.textContent?.length).toBeGreaterThan(5);
    analytics.unmount();
  });
});

import {
  AdminPage,
  MerchantPage,
  OnboardingPage,
  TechnicianPage,
} from "@/features/fixhub24/workspaces";
import { AccountPage } from "@/features/fixhub24/account";
import {
  Brand,
  CategoryGrid,
  Footer,
  Header,
  LocaleControl,
  Steps,
  Trust,
} from "@/features/fixhub24/shared";

describe("workspace and shared chrome surfaces", () => {
  it("merchant, technician, admin and onboarding pages render", () => {
    for (const node of [
      <MerchantPage key="m" page="overview" />,
      <MerchantPage key="m2" page="requests" />,
      <TechnicianPage key="t" page="overview" />,
      <TechnicianPage key="t2" page="jobs" />,
      <AdminPage key="a" page="overview" />,
      <AdminPage key="a2" page="merchants" />,
      <OnboardingPage key="o" step={0} />,
      <OnboardingPage key="o2" step={3} />,
      <AccountPage key="ac" page="profile" />,
      <AccountPage key="ac2" page="settings" />,
    ]) {
      const view = wrap(node, true);
      expect(document.body.textContent?.length).toBeGreaterThan(5);
      view.unmount();
    }
  });

  it("shared header, footer and trust chrome render", () => {
    const view = wrap(
      <>
        <Brand />
        <LocaleControl />
        <Header />
        <CategoryGrid />
        <Steps />
        <Trust />
        <Footer />
      </>,
    );
    expect(document.body.textContent?.length).toBeGreaterThan(50);
    view.unmount();
  });
});
