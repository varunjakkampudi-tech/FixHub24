import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  Bell,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Globe,
  MapPin,
  Search,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { enabledServices } from "../location-model";
import { servicePhoto } from "../service-photos";
import { Brand, CategoryIcon, LocaleControl } from "../shared";
import { DemoOnly } from "../not-available";
import { useApp, AppShell, statusLabel } from "./shared";

function AppWelcomeDemo() {
  const { tr, city, locale } = useApp();
  return (
    <AppShell nav={false}>
      <section className="app-welcome">
        <div className="app-welcome-brand">
          <h1>
            <Brand />
          </h1>
          <p>
            {tr("Home services in", "ఇంటి సేవలు")} {city?.names[locale] ?? "Tanuku"}
          </p>
        </div>
        <img
          src={servicePhoto("ac")}
          alt=""
          className="app-welcome-photo"
          fetchPriority="high"
          decoding="async"
          width={944}
          height={704}
        />
        <p className="app-sample-tag">{tr("PREVIEW photo", "ప్రివ్యూ చిత్రం")}</p>
        <ul className="app-checks">
          <li>
            <ShieldCheck />
            {tr(
              "Merchants reviewed before going live (planned)",
              "ప్రారంభానికి ముందు వ్యాపారుల సమీక్ష (ప్రణాళికలో ఉంది)",
            )}
          </li>
          <li>
            <ClipboardCheck />
            {tr("Itemised estimate before you book", "బుక్ చేసే ముందు అంశాల వారీగా అంచనా")}
          </li>
          <li>
            <Timer />
            {tr("You approve any final quote", "తుది కోట్‌ను మీరే ఆమోదిస్తారు")}
          </li>
        </ul>
        <div className="app-welcome-lang">
          <Globe aria-hidden="true" />
          <LocaleControl />
        </div>
        <Button asChild size="lg" className="app-cta">
          <Link to="/app/home">
            {tr("Get started", "ప్రారంభించండి")}
            <ArrowRight />
          </Link>
        </Button>
        <p className="app-small">
          {tr("Already have a preview account?", "ఇప్పటికే ప్రివ్యూ ఖాతా ఉందా?")}{" "}
          <Link to="/sign-in" className="text-link">
            {tr("Sign in", "సైన్ ఇన్")}
          </Link>
        </p>
      </section>
    </AppShell>
  );
}

/* ---------- 2. Home ---------- */

function AppHomeDemo() {
  const { tr, locale, state, cityId, city, persona } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const services = enabledServices(state, cityId);
  const hour = new Date().getHours();
  const greet =
    hour < 12
      ? tr("Good morning", "శుభోదయం")
      : hour < 17
        ? tr("Good afternoon", "శుభ మధ్యాహ్నం")
        : tr("Good evening", "శుభ సాయంత్రం");
  const active = state.bookings.find(
    (b) => b.customerId === persona?.id && !["complete", "cancelled", "expired"].includes(b.status),
  );
  return (
    <AppShell>
      <header className="app-home-top">
        <div>
          <Brand />
          <Link to="/customer/location" className="app-loc">
            <MapPin aria-hidden="true" />
            {city?.names[locale] ?? "Tanuku"}
            <ChevronRight aria-hidden="true" />
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <Link
            to="/customer/notifications"
            className="app-icon-btn"
            aria-label={tr("Notifications", "నోటిఫికేషన్‌లు")}
          >
            <Bell />
          </Link>
          <LocaleControl />
        </div>
      </header>
      <section className="app-greet">
        <h1>{greet}</h1>
        <p>{tr("Find help for your home today", "ఈరోజు మీ ఇంటికి సహాయం పొందండి")}</p>
        <form
          className="app-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ to: "/search", search: { q } });
          }}
        >
          <Search aria-hidden="true" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr("Search for services…", "సేవల కోసం వెతకండి…")}
            aria-label={tr("Search for services", "సేవల కోసం వెతకండి")}
          />
        </form>
      </section>
      {active && (
        <Link to="/app/track/$id" params={{ id: active.id }} className="app-alert">
          <Timer aria-hidden="true" />
          <span>
            <strong>
              {tr("Your request", "మీ అభ్యర్థన")} {active.id}
            </strong>
            <br />
            {statusLabel(active, locale)}
          </span>
          <ChevronRight aria-hidden="true" />
        </Link>
      )}
      {services.length === 0 ? (
        <p className="app-empty">
          {tr("No verified providers in your location yet.", "మీ ప్రాంతంలో ధృవీకరించిన నిపుణులు ఇంకా లేరు.")}
        </p>
      ) : (
        <div className="app-tiles">
          {services.map((s) => (
            <Link
              key={s.id}
              to="/app/service/$id"
              params={{ id: s.categoryId }}
              className="app-tile"
            >
              <CategoryIcon id={s.categoryId} />
              <span>{s.names[locale]}</span>
            </Link>
          ))}
        </div>
      )}
      <Link to="/customer/book/new" className="app-help-card">
        <CircleHelp aria-hidden="true" />
        <span>
          <strong>{tr("Need help?", "సహాయం కావాలా?")}</strong>
          <br />
          {tr("Tell us the problem and we’ll suggest a service.", "సమస్య చెప్పండి, సరైన సేవను సూచిస్తాం.")}
        </span>
        <ChevronRight aria-hidden="true" />
      </Link>
      <div className="app-section-head">
        <h2>{tr("Popular near you", "మీ ప్రాంతంలో ప్రసిద్ధమైనవి")}</h2>
        <Link to="/services" className="text-link">
          {tr("See all", "అన్నీ చూడండి")}
        </Link>
      </div>
      <div className="app-carousel">
        {services
          .filter((s) => servicePhoto(s.categoryId))
          .map((s) => (
            <Link
              key={s.id}
              to="/app/service/$id"
              params={{ id: s.categoryId }}
              className="app-photo-card"
            >
              <img
                src={servicePhoto(s.categoryId)}
                alt=""
                loading="lazy"
                decoding="async"
                width={944}
                height={704}
              />
              <span>{s.names[locale]}</span>
            </Link>
          ))}
      </div>
      <p className="app-sample-tag">
        {tr(
          "Photos are PREVIEW images, not real professionals.",
          "చిత్రాలు ప్రివ్యూ మాత్రమే, నిజమైన నిపుణులు కాదు.",
        )}
      </p>
    </AppShell>
  );
}

/* ---------- 4. Service details ---------- */

export function AppWelcome() {
  return (
    <DemoOnly>
      <AppWelcomeDemo />
    </DemoOnly>
  );
}

export function AppHome() {
  return (
    <DemoOnly>
      <AppHomeDemo />
    </DemoOnly>
  );
}
