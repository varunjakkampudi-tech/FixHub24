import { Link, useRouterState } from "@tanstack/react-router";
import { useId, useState } from "react";
import {
  Bell,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  Plus,
  Settings,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey } from "../demo-copy";
import { type Role } from "../demo-model";

/**
 * Discoverable preview-persona entry for preview role-denial states (booking and
 * customer/merchant/technician/admin workspaces). Demo-only module: it is
 * reached only through demo surfaces, so production builds never render it.
 * Reuses the existing demo login (demo-context) and links to the /demo
 * persona picker (/sign-in is the real email-code flow even in demo builds);
 * choosing here stays on the current route so the gate opens in
 * place instead of sending the visitor hunting for the toolbar switcher.
 */
export function DemoPersonaEntry({ role }: { role: Role }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const personas = demo.state.personas.filter((p) => !p.deactivated);
  const preferred = personas.find((p) => p.role === role) ?? personas[0];
  const [selected, setSelected] = useState(preferred?.id ?? "");
  const headingId = useId();
  const selectId = useId();
  const value = personas.some((p) => p.id === selected) ? selected : (preferred?.id ?? "");
  return (
    <section
      aria-labelledby={headingId}
      data-testid="demo-persona-entry"
      className="mt-6 max-w-xl rounded-lg border border-border bg-card p-5"
    >
      <h2 id={headingId} className="text-lg font-bold">
        {dt("personaEntry", locale)} · {dt(role, locale)}
      </h2>
      <div className="mt-3">
        <Notice warning>{dt("personaEntryHelp", locale)}</Notice>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value) demo.login(value);
        }}
      >
        <label className="form-label" htmlFor={selectId}>
          {dt("personaPickerLabel", locale)}
        </label>
        <select
          id={selectId}
          className="form-input"
          value={value}
          onChange={(e) => setSelected(e.target.value)}
        >
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {dt(p.role, locale)}
            </option>
          ))}
        </select>
        <div className="demo-action-row">
          <Button type="submit" disabled={!value}>
            {dt("continueAsPersona", locale)}
          </Button>
          <Button asChild variant="outline">
            <Link to="/demo">{dt("switcher", locale)}</Link>
          </Button>
        </div>
      </form>
    </section>
  );
}

/** Compact labelled link to the /demo preview-persona picker (preview only). */
export function DemoPersonaSwitchLink({ className }: { className?: string }) {
  const { locale } = useFixHub24();
  return (
    <Link to="/demo" className={className} data-testid="demo-persona-switch">
      <span>{dt("switchPersona", locale)}</span>
    </Link>
  );
}

export function RoleGate({ role, children }: { role: Role; children: React.ReactNode }) {
  const { persona } = useDemo();
  const { locale } = useFixHub24();
  if (!persona || !(persona.role === role || (role === "admin" && persona.role === "operations")))
    return (
      <>
        <PageTop title={dt("signin", locale)} />
        <Notice warning>{dt("permission", locale)}</Notice>
        <DemoPersonaEntry role={role} />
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
      <div className="workspace-rail">
        <p className="workspace-rail-title">
          {dt(role === "operations" ? "operations" : role, locale)}
        </p>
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
                activeOptions={{ exact: true }}
                aria-current={active ? "page" : undefined}
                className={active ? "active" : ""}
              >
                <Icon aria-hidden="true" />
                <span>{dt(key, locale)}</span>
              </Link>
            );
          })}
          <Link
            to="/demo"
            activeOptions={{ exact: true }}
            title={dt("switchPersona", locale)}
            aria-label={dt("switchPersona", locale)}
            data-testid="demo-persona-switch"
          >
            <Users aria-hidden="true" />
            <span>{dt("switchPersona", locale)}</span>
          </Link>
        </nav>
      </div>
      <div className="workspace-main">{children}</div>
    </main>
  );
}
