import { Link, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  Plus,
  Settings,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey } from "../demo-copy";
import { type Role } from "../demo-model";

export function RoleGate({ role, children }: { role: Role; children: React.ReactNode }) {
  const { persona } = useDemo();
  const { locale } = useFixHub24();
  if (!persona || !(persona.role === role || (role === "admin" && persona.role === "operations")))
    return (
      <>
        <PageTop title={dt("signin", locale)} />
        <Notice warning>{dt("permission", locale)}</Notice>
        <Button asChild>
          <Link to="/sign-in">{dt("signin", locale)}</Link>
        </Button>
      </>
    );
  return <>{children}</>;
}

const railNav: Record<string, [string, DemoKey, typeof LayoutDashboard][]> = {
  customer: [
    ["/customer", "home", LayoutDashboard],
    ["/customer/bookings", "bookings", CalendarDays],
    ["/customer/book/new", "newBooking", Plus],
    ["/customer/notifications", "notifications", Bell],
    ["/customer/profile", "profile", UserRound],
    ["/demo", "scenario", FlaskConical],
  ],
  merchant: [
    ["/merchant", "home", LayoutDashboard],
    ["/merchant/requests", "inbox", ClipboardList],
    ["/merchant/jobs", "jobs", CalendarDays],
    ["/merchant/onboarding/business", "onboard", Settings],
    ["/merchant/notifications", "notifications", Bell],
    ["/merchant/profile", "profile", UserRound],
    ["/demo", "scenario", FlaskConical],
  ],
  technician: [
    ["/technician", "home", LayoutDashboard],
    ["/technician/jobs", "jobs", ClipboardList],
    ["/technician/upcoming", "bookings", CalendarDays],
    ["/technician/notifications", "notifications", Bell],
    ["/technician/profile", "profile", UserRound],
    ["/demo", "scenario", FlaskConical],
  ],
  admin: [
    ["/admin", "home", LayoutDashboard],
    ["/admin/bookings", "bookings", CalendarDays],
    ["/admin/notifications", "notifications", Bell],
    ["/demo", "scenario", FlaskConical],
  ],
  operations: [
    ["/admin", "home", LayoutDashboard],
    ["/admin/bookings", "bookings", CalendarDays],
    ["/admin/notifications", "notifications", Bell],
    ["/demo", "scenario", FlaskConical],
  ],
};

/**
 * Fixture workspaces use the same charcoal rail as the real workspaces,
 * so demo/customer/merchant/technician/admin routes share one layout.
 */
export function DemoWorkspace({ role, children }: { role: Role; children: React.ReactNode }) {
  const { locale } = useFixHub24();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const list = railNav[role] ?? railNav.customer ?? [];
  return (
    <main id="main" className="workspace">
      <aside className="workspace-rail">
        <h2>{dt(role === "operations" ? "operations" : role, locale)}</h2>
        <nav aria-label={dt(role === "operations" ? "operations" : role, locale)}>
          {list.map(([to, key, Icon]) => {
            const active =
              path === to ||
              (!["/customer", "/merchant", "/technician", "/admin", "/demo"].includes(to) &&
                path.startsWith(`${to}/`));
            return (
              <Link
                key={to}
                to={to}
                title={dt(key, locale)}
                aria-label={dt(key, locale)}
                aria-current={active ? "page" : undefined}
                className={active ? "active" : ""}
              >
                <Icon aria-hidden="true" />
                <span>{dt(key, locale)}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="workspace-main">{children}</div>
    </main>
  );
}
