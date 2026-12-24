import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  Users,
  Settings,
  CircleHelp,
  ShieldCheck,
  Bell,
  MapPin,
  Clock,
  Wallet,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFixHub24 } from "./context";
import { type MessageKey } from "./locales";
import { AuthSkeleton, PageShell, PageTop, Notice, useMobileNav } from "./shared";
import { RegistryAdmin } from "./registry-admin";
import { DemoRolePage, DemoOnboarding } from "./demo-pages";
import { resolveApiSession, type ApiSessionMode } from "./api-client";
import { RealMerchantPage } from "./real-merchant";
import { WhatsAppPreferencesSection } from "./account";
import { DEMO_MODE_ENABLED } from "./demo-mode";
import { AdminHealthDiagnostics } from "./admin-health";
import { TechnicianJobs } from "./real-technician";
import {
  AdminApplications,
  AdminAuditLog,
  AdminBookings,
  AdminDisputes,
  AdminMerchants,
  AdminOverview,
  AdminRoles,
} from "./real-admin";
import {
  MerchantAnalytics,
  MerchantApplicationForm,
  MerchantAvailability,
  MerchantOverview,
  MerchantProfileForm,
  MerchantServicesPricing,
  MerchantTeam,
  MerchantVerificationStatus,
} from "./real-merchant-manage";
import { CustomerProfileForm, NotificationsPanel } from "./real-account";
import { MerchantDisputes } from "./real-disputes";
import { AdminCsvExportsPanel, MerchantEarningsPanel } from "./real-extras";
import { CapacitySettings } from "./capacity-settings";
import { PushSettingsPanel } from "./push-settings";

const merchantNav: [string, MessageKey, typeof LayoutDashboard][] = [
  ["/merchant", "overview", LayoutDashboard],
  ["/merchant/requests", "incoming", ClipboardList],
  ["/merchant/jobs", "jobs", ClipboardList],
  ["/merchant/calendar", "calendar", CalendarDays],
  ["/merchant/technicians", "team", Users],
  ["/merchant/availability", "availability", Clock],
  ["/merchant/verification", "verificationCenter", ShieldCheck],
  ["/merchant/pricing", "earnings", Wallet],
  ["/merchant/analytics", "analyticsTitle", ClipboardList],
  ["/merchant/disputes", "disputesTitle", CircleHelp],
  ["/merchant/notifications", "notifications", Bell],
  ["/merchant/settings", "settings", Settings],
  ["/merchant/support", "help", CircleHelp],
];
const adminNav: [string, MessageKey, typeof LayoutDashboard][] = [
  ["/admin", "overview", LayoutDashboard],
  ["/admin/operations", "operations", ClipboardList],
  ["/admin/bookings", "bookings", CalendarDays],
  ["/admin/merchants", "merchants", Users],
  ["/admin/dispatch", "dispatch", MapPin],
  ["/admin/verification", "verificationCenter", ShieldCheck],
  ["/admin/complaints", "disputesTitle", CircleHelp],
  ["/admin/access/roles", "rolesTitle", ShieldCheck],
  ["/admin/audit", "audit", Clock],
  ["/admin/health", "healthChecks", ShieldCheck],
  ["/admin/support", "help", CircleHelp],
  ["/admin/settings", "settings", Settings],
];
const technicianNav: [string, MessageKey, typeof LayoutDashboard][] = [
  ["/technician", "todaysJobs", ClipboardList],
  ["/technician/upcoming", "upcoming", CalendarDays],
  ["/technician/availability", "availability", Clock],
  ["/technician/notifications", "notifications", Bell],
  ["/technician/profile", "profile", Users],
  ["/technician/support", "help", CircleHelp],
];

function Workspace({
  role,
  children,
  functionalPreview = false,
}: {
  role: string;
  children: ReactNode;
  functionalPreview?: boolean;
}) {
  const { t } = useFixHub24();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const mobileNav = useMobileNav(820);
  const [collapsed, setCollapsed] = useState(false);
  const list = role === "admin" ? adminNav : role === "technician" ? technicianNav : merchantNav;
  // Longest-prefix section match so detail routes keep their section
  // current; the section root (/merchant) must not claim every subpage.
  const activeDest = list
    .map(([to]) => to)
    .filter((dest) =>
      // Section root exact only: /merchant/profile has no rail item, so
      // Overview must not claim it (bottom nav marks Profile current).
      ["/merchant", "/technician", "/admin"].includes(dest)
        ? path === dest
        : path === dest || path.startsWith(`${dest}/`),
    )
    .sort((a, b) => b.length - a.length)[0];
  return (
    <PageShell role={role} functionalPreview={functionalPreview}>
      <main id="main" className={`workspace ${collapsed ? "rail-collapsed" : ""}`}>
        <div className="workspace-rail">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t(collapsed ? "expandNavigation" : "collapseNavigation")}
            aria-expanded={!collapsed}
            aria-controls="workspace-rail-nav"
            onClick={() => setCollapsed(!collapsed)}
            className="mb-4"
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
          <p className="workspace-rail-title">{t(role as MessageKey)}</p>
          {/* Distinct from the site header's "Primary navigation" landmark:
              two navigation landmarks with the same name are
              indistinguishable in a screen reader's landmark list. */}
          <nav
            id="workspace-rail-nav"
            aria-label={`${t(role as MessageKey)} ${t("navigationLabel")}`}
          >
            {!mobileNav && list.map(([to, key, Icon]) => (
              <Link
                to={to}
                key={to}
                title={t(key)}
                aria-label={t(key)}
                activeOptions={{ exact: true }}
                aria-current={!mobileNav && to === activeDest ? "page" : undefined}
                className={to === activeDest ? "active" : ""}
              >
                <Icon aria-hidden="true" />
                <span>{t(key)}</span>
              </Link>
            ))}
          </nav>
        </div>
        <div className="workspace-main">{children}</div>
      </main>
    </PageShell>
  );
}

type SessionState = "checking" | { mode: ApiSessionMode; roles: string[] };

function useSession(): SessionState {
  const [session, setSession] = useState<SessionState>(
    DEMO_MODE_ENABLED ? { mode: "demo", roles: [] } : "checking",
  );
  useEffect(() => {
    if (DEMO_MODE_ENABLED) return;
    let active = true;
    void resolveApiSession().then((value) => {
      if (active) setSession(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return session;
}

/**
 * Fail-closed gate shared by the real workspaces. Returns the blocked UI, or
 * null when the signed-in account holds the required role.
 */
function gateBlocked(
  session: SessionState,
  titleKey: MessageKey,
  role: string,
  t: (key: MessageKey) => string,
): ReactNode | null {
  if (session === "checking")
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t(titleKey)} />
          <AuthSkeleton label={t("checkingAccess")} />
        </main>
      </PageShell>
    );
  if (session.mode === "unauthenticated")
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t(titleKey)} />
          <Notice warning>
            <Link className="inline-flex min-h-11 items-center underline" to="/sign-in">
              {t("signin")}
            </Link>
          </Notice>
        </main>
      </PageShell>
    );
  if (session.mode !== "authenticated")
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t(titleKey)} />
          <Notice warning>{t("serviceUnavailable")}</Notice>
        </main>
      </PageShell>
    );
  if (!session.roles.includes(role))
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t(titleKey)} />
          <Notice error>{t("accessDeniedReal")}</Notice>
          {role === "merchant" && (
            <p className="mt-4">
              <Link className="underline" to="/merchant/onboarding">
                {t("applyTitle")}
              </Link>
            </p>
          )}
        </main>
      </PageShell>
    );
  return null;
}

function WorkspaceNotAvailable({ role }: { role: string }) {
  const { t } = useFixHub24();
  return (
    <Workspace role={role} functionalPreview>
      <PageTop title={t("notAvailableTitle")} />
      <Notice warning>{t("notAvailableDesc")}</Notice>
    </Workspace>
  );
}

export function MerchantPage({ page = "overview" }: { page?: string }) {
  const { t } = useFixHub24();
  const session = useSession();
  if (DEMO_MODE_ENABLED) return <DemoRolePage role="merchant" page={page} />;
  const blocked = gateBlocked(session, "merchant", "merchant", t);
  if (blocked) return blocked;

  let content: ReactNode;
  if (page === "requests" || page.startsWith("requests/")) {
    content = <RealMerchantPage page="requests" />;
  } else if (
    page === "jobs" ||
    page.startsWith("jobs/") ||
    page === "calendar" ||
    page === "history"
  ) {
    content = <RealMerchantPage page="jobs" />;
  } else if (page === "overview") {
    content = <MerchantOverview />;
  } else if (page === "analytics") {
    content = (
      <div className="space-y-8">
        <MerchantAnalytics />
        <MerchantEarningsPanel />
      </div>
    );
  } else if (page === "availability") {
    content = (
      <div className="space-y-8">
        <MerchantAvailability />
        <CapacitySettings />
      </div>
    );
  } else if (page === "verification") {
    content = <MerchantVerificationStatus />;
  } else if (page === "pricing" || page === "services") {
    content = <MerchantServicesPricing />;
  } else if (page === "profile" || page === "settings" || page === "coverage") {
    content = (
      <section className="space-y-5">
        <PageTop title={t(page === "profile" ? "profile" : "settings")} />
        <MerchantProfileForm />
      </section>
    );
  } else if (
    page === "technicians" ||
    page.startsWith("technicians/") ||
    page === "settings/team"
  ) {
    content = <MerchantTeam />;
  } else if (page === "disputes") {
    content = <MerchantDisputes />;
  } else if (page === "notifications") {
    content = (
      <section className="space-y-8">
        <PageTop title={t("notifications")} />
        <NotificationsPanel />
        <PushSettingsPanel />
        <WhatsAppPreferencesSection role="merchant" />
      </section>
    );
  } else {
    return <WorkspaceNotAvailable role="merchant" />;
  }
  return (
    <Workspace role="merchant" functionalPreview>
      {content}
    </Workspace>
  );
}

export function TechnicianPage({ page = "overview" }: { page?: string }) {
  const { t } = useFixHub24();
  const session = useSession();
  if (DEMO_MODE_ENABLED) return <DemoRolePage role="technician" page={page} />;
  const blocked = gateBlocked(session, "technician", "technician", t);
  if (blocked) return blocked;

  let content: ReactNode;
  if (
    [
      "overview",
      "jobs",
      "acknowledge",
      "approval",
      "completion",
      "directions",
      "quote",
      "start-work",
    ].includes(page) ||
    page.startsWith("jobs/")
  ) {
    content = <TechnicianJobs />;
  } else if (page === "upcoming") {
    content = <TechnicianJobs upcomingOnly />;
  } else if (page === "notifications") {
    content = (
      <section className="space-y-5">
        <PageTop title={t("notifications")} />
        <NotificationsPanel />
        <PushSettingsPanel />
      </section>
    );
  } else if (page === "profile" || page === "settings") {
    content = (
      <section className="space-y-8">
        <PageTop title={t("profile")} />
        <CustomerProfileForm />
      </section>
    );
  } else if (page === "support") {
    // The technician support route renders SupportPage directly; this
    // branch is only a fallback for direct TechnicianPage use.
    content = (
      <section className="space-y-5">
        <PageTop title={t("help")} />
        <Notice warning>{t("notAvailableDesc")}</Notice>
        <Link className="underline" to="/help">
          {t("help")}
        </Link>
      </section>
    );
  } else {
    return <WorkspaceNotAvailable role="technician" />;
  }
  return (
    <Workspace role="technician" functionalPreview>
      {content}
    </Workspace>
  );
}

function LanguageSettings() {
  const { t, locale, setLocale } = useFixHub24();
  return (
    <section className="space-y-3" aria-labelledby="language-settings-title">
      <h2 id="language-settings-title" className="text-lg font-semibold">
        {t("languageSettings")}
      </h2>
      <div className="flex flex-wrap gap-3" role="group" aria-label={t("language")}>
        <Button
          type="button"
          variant={locale === "te-IN" ? "default" : "outline"}
          aria-pressed={locale === "te-IN"}
          onClick={() => setLocale("te-IN")}
        >
          తెలుగు
        </Button>
        <Button
          type="button"
          variant={locale === "en-IN" ? "default" : "outline"}
          aria-pressed={locale === "en-IN"}
          onClick={() => setLocale("en-IN")}
        >
          English
        </Button>
      </div>
    </section>
  );
}

export function AdminPage({ page = "overview" }: { page?: string }) {
  const { t, locale } = useFixHub24();
  const session = useSession();
  if (DEMO_MODE_ENABLED) return <RegistryAdmin page={page} />;
  const blocked = gateBlocked(session, "admin", "admin", t);
  if (blocked) return blocked;

  let content: ReactNode;
  if (["overview", "dashboard", "analytics", "reports"].includes(page)) {
    content = (
      <div className="space-y-8">
        <AdminOverview />
        <AdminCsvExportsPanel />
      </div>
    );
  } else if (page === "health") {
    content = (
      <section className="space-y-5">
        <PageTop title={t("admin")} />
        <AdminHealthDiagnostics locale={locale} />
      </section>
    );
  } else if (
    page === "verification" ||
    page === "merchants/applications" ||
    page === "merchants/$id/verify"
  ) {
    content = (
      <div className="space-y-10">
        <AdminApplications />
        <AdminMerchants as="h2" />
      </div>
    );
  } else if (page === "merchants" || page === "merchants/$id") {
    content = <AdminMerchants />;
  } else if (page === "access" || page === "access/roles") {
    content = <AdminRoles />;
  } else if (page === "audit") {
    content = <AdminAuditLog />;
  } else if (
    page === "operations" ||
    page === "bookings" ||
    page === "bookings/$id" ||
    page === "dispatch"
  ) {
    content = <AdminBookings />;
  } else if (page === "dispatch/exceptions") {
    content = <AdminBookings exceptionsOnly />;
  } else if (page === "complaints" || page.startsWith("disputes/")) {
    content = <AdminDisputes />;
  } else if (page === "notifications") {
    content = (
      <section className="space-y-5">
        <PageTop title={t("notifications")} />
        <NotificationsPanel />
      </section>
    );
  } else if (page === "settings") {
    // Real account settings for the signed-in admin: own profile (generic
    // /api/v1/profile), notification preferences/inbox, display language.
    content = (
      <section className="space-y-8">
        <PageTop title={t("settings")} desc={t("adminSettingsDesc")} />
        <CustomerProfileForm />
        <LanguageSettings />
        <NotificationsPanel />
      </section>
    );
  } else {
    return <WorkspaceNotAvailable role="admin" />;
  }
  return (
    <Workspace role="admin" functionalPreview>
      {content}
    </Workspace>
  );
}

export function OnboardingPage({ step = 0 }: { step?: number }) {
  const { t } = useFixHub24();
  const session = useSession();
  void step;
  if (DEMO_MODE_ENABLED) return <DemoOnboarding step={step} />;
  if (session === "checking")
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t("onboard")} />
          <AuthSkeleton label={t("checkingAccess")} />
        </main>
      </PageShell>
    );
  if (session.mode === "unauthenticated")
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t("onboard")} />
          <Notice warning>
            <Link to="/sign-in">{t("signin")}</Link>
          </Notice>
        </main>
      </PageShell>
    );
  if (session.mode !== "authenticated")
    return (
      <PageShell functionalPreview>
        <main id="main" className="wrap">
          <PageTop title={t("onboard")} />
          <Notice warning>{t("serviceUnavailable")}</Notice>
        </main>
      </PageShell>
    );
  // The application endpoint enforces the customer role and review rules;
  // every onboarding step maps to this one real form + status view.
  return (
    <PageShell functionalPreview>
      <main id="main" className="wrap pb-10">
        <MerchantApplicationForm />
      </main>
    </PageShell>
  );
}
