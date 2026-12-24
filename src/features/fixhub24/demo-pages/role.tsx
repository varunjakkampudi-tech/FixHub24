import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey, categoryLabel } from "../demo-copy";
import { PriceBreakdown } from "../demo-price";
import { calculate, categoriesDemo, type Role } from "../demo-model";
import { rolePath } from "../demo-controls";
import { DemoWorkspace, RoleGate } from "./shared";
import { DemoNotifications } from "./notifications";
import { BookingList } from "./bookings-list";
import { PricingPanel, AvailabilityPanel, AuditPanel } from "./panels";

export function DemoRolePage({ role, page = "overview" }: { role: Role; page?: string }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const d = (k: DemoKey) => dt(k, locale);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const targetId = page.includes("$id") ? pathname.split("/")[3] : undefined;
  const profile = page.includes("profile") || page.includes("settings");
  return (
    <PageShell role={role}>
      <DemoWorkspace role={role}>
        <RoleGate role={role}>
          {page === "notifications" ? (
            <DemoNotifications />
          ) : (
            <>
              <PageTop
                title={`${d(role)} · ${demo.persona?.name ?? "PREVIEW"}`}
                desc={d("boundary")}
              />
              <nav className="demo-action-row">
                <Button asChild variant="outline">
                  <Link to={rolePath(role)}>{d("home")}</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link
                    to={
                      role === "merchant"
                        ? "/merchant/notifications"
                        : role === "technician"
                          ? "/technician/notifications"
                          : role === "customer"
                            ? "/customer/notifications"
                            : "/admin/notifications"
                    }
                  >
                    {d("notifications")}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/demo">{d("scenario")}</Link>
                </Button>
                {role === "customer" && (
                  <Button asChild>
                    <Link to="/customer/book/new">{d("newBooking")}</Link>
                  </Button>
                )}
                {role === "merchant" && (
                  <Button asChild variant="outline">
                    <Link to="/merchant/onboarding/business">{d("onboard")}</Link>
                  </Button>
                )}
              </nav>
              {profile ? (
                <>
                  <Notice>{d("registrationNotice")}</Notice>
                  <p>
                    {demo.persona?.name} · {d(role)}
                  </p>
                  <Button asChild variant="outline">
                    <Link to="/communications/preferences">
                      {locale === "te-IN" ? "SMS / WhatsApp అనుమతులు" : "SMS / WhatsApp consent"}
                    </Link>
                  </Button>
                  <Button onClick={demo.logout}>{d("signout")}</Button>
                </>
              ) : page === "pricing" && role === "admin" ? (
                <PricingPanel />
              ) : page === "pricing" && role === "merchant" ? (
                <>
                  <Notice warning>{d("hypothesis")}</Notice>
                  <div className="demo-example-grid">
                    {categoriesDemo.map((c) => (
                      <article className="service-card" key={c}>
                        <h2>{categoryLabel(c, locale)}</h2>
                        <PriceBreakdown
                          price={calculate(
                            demo.state.merchants.find((m) => m.id === demo.persona?.merchantId)
                              ?.catalog?.[c] ?? demo.state.policy[c],
                          )}
                          merchant
                        />
                      </article>
                    ))}
                  </div>
                  <Button asChild variant="outline">
                    <Link to="/merchant/onboarding/pricing">{d("save")}</Link>
                  </Button>
                </>
              ) : page === "availability" ||
                page === "technicians" ||
                page === "team" ||
                page === "settings/team" ||
                (role === "admin" && page === "merchants") ? (
                <AvailabilityPanel role={role} />
              ) : page === "audit" || page === "events" || page === "reports" ? (
                <AuditPanel />
              ) : (
                <BookingList role={role} targetId={targetId} />
              )}
            </>
          )}
        </RoleGate>
      </DemoWorkspace>
    </PageShell>
  );
}
