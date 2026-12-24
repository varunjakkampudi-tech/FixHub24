import { Link, useNavigate } from "@tanstack/react-router";
import {
  Bell,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Globe,
  Heart,
  Home,
  LogOut,
  MapPin,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoOnly } from "../not-available";
import { useApp, Top, AppShell, initials } from "./shared";

function AppProfileDemo() {
  const { tr, persona, logout, login, locale } = useApp();
  const navigate = useNavigate();
  const rows: [typeof Home, string, string, string?][] = [
    [CalendarDays, tr("My bookings", "నా బుకింగ్‌లు"), "/customer/bookings"],
    [Heart, tr("Saved professionals", "సేవ్ చేసిన నిపుణులు"), "/customer/bookings"],
    [MapPin, tr("Addresses", "చిరునామాలు"), "/customer/addresses"],
    [Wallet, tr("Payments (PREVIEW, none connected)", "చెల్లింపులు (PREVIEW)"), "/customer/settings"],
    [CircleHelp, tr("Help & support", "సహాయం"), "/customer/support"],
    [
      Globe,
      tr("Language", "భాష"),
      "/customer/settings/language",
      locale === "te-IN" ? "తెలుగు" : "English",
    ],
    [Bell, tr("Notifications", "నోటిఫికేషన్‌లు"), "/customer/notifications"],
    [ShieldCheck, tr("Privacy", "గోప్యత"), "/customer/settings/privacy"],
  ];
  return (
    <AppShell>
      <Top title={tr("My profile", "నా ప్రొఫైల్")} back={false} />
      <section className="app-body">
        <div className="app-profile-head">
          <span className="app-avatar lg">{persona ? initials(persona.name) : "?"}</span>
          <div className="min-w-0">
            <strong>{persona?.name ?? tr("Not signed in", "సైన్ ఇన్ కాలేదు")}</strong>
            <p className="app-muted">
              {tr("Fictional preview account · no phone stored", "కల్పిత ప్రివ్యూ ఖాతా · ఫోన్ నిల్వ లేదు")}
            </p>
          </div>
        </div>
        {!persona && (
          <Button className="app-cta" onClick={() => login("sample-c1")}>
            {tr("Continue as PREVIEW Customer A", "PREVIEW కస్టమర్ Aగా కొనసాగండి")}
          </Button>
        )}
        <ul className="app-menu">
          {rows.map(([I, label, to, extra]) => (
            <li key={label}>
              <Link to={to}>
                <I aria-hidden="true" />
                <span>{label}</span>
                {extra && <em>{extra}</em>}
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
          {persona && (
            <li>
              <button
                onClick={() => {
                  logout();
                  navigate({ to: "/app" });
                }}
              >
                <LogOut aria-hidden="true" />
                <span>{tr("Log out", "లాగ్ అవుట్")}</span>
              </button>
            </li>
          )}
        </ul>
      </section>
    </AppShell>
  );
}

/* Demo-only app preview: production renders an honest not-available state. */

export function AppProfile() {
  return (
    <DemoOnly>
      <AppProfileDemo />
    </DemoOnly>
  );
}
