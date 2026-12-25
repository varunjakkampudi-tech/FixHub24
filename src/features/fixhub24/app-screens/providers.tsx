import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "../demo-model";
import { placeLabel } from "../location-model";
import { eligibleMerchants } from "../provider-availability";
import { DemoOnly } from "../not-available";
import { useApp, Top, AppShell, catOf, usePrice, initials, nextDays } from "./shared";

function AppProvidersDemo({ id }: { id: string }) {
  const { tr, locale, state, cityId, city } = useApp();
  const category = catOf(id);
  const price = usePrice(category);
  const days = nextDays(4, locale);
  const [day, setDay] = useState(days[0]!.iso);
  const list = eligibleMerchants(state, cityId, category, day);
  return (
    <AppShell nav={false}>
      <Top title={tr("Available professionals", "అందుబాటులో ఉన్న నిపుణులు")} />
      <section className="app-body">
        <fieldset className="app-chips-fieldset">
          <legend className="sr-only">{tr("Date", "తేదీ")}</legend>
          <div className="app-chips">
            {days.map((d) => (
              <label key={d.iso} className={day === d.iso ? "on" : ""}>
                <input
                  type="radio"
                  name="provider-date"
                  className="sr-only"
                  checked={day === d.iso}
                  onChange={() => setDay(d.iso)}
                />
                <span>{d.week}</span>
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
        {list.length === 0 ? (
          <p className="app-empty">
            {tr(
              "No verified providers for this service in",
              "ఈ సేవకు ధృవీకరించిన నిపుణులు లేరు:",
            )}{" "}
            {city?.names[locale]}.
          </p>
        ) : (
          <ul className="app-cards">
            {list.map((m) => (
              <li key={m.id} className="app-pro">
                <Link to="/app/provider/$id" params={{ id: m.id }} className="app-pro-head">
                  <span className="app-avatar">{initials(m.name)}</span>
                  <span className="min-w-0">
                    <strong>{m.name}</strong>
                    <span className="app-muted">{m.hours}</span>
                    <span className="app-badge-sm">
                      <ShieldCheck />
                      {tr("PREVIEW verification", "PREVIEW ధృవీకరణ")}
                    </span>
                  </span>
                </Link>
                <div className="app-pro-foot">
                  <span>
                    <strong>{money(price.total, locale)}</strong> {tr("est.", "అంచనా")}
                  </span>
                  <Button asChild size="sm">
                    <Link to="/app/book/details" search={{ category, merchant: m.id, date: day }}>
                      {tr("Book now", "బుక్ చేయండి")}
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="app-sample-tag">
          {tr(
            "Fictional merchants. No ratings are shown because none are verified.",
            "కల్పిత వ్యాపారులు. ధృవీకరించిన రేటింగ్‌లు లేవు కాబట్టి చూపించడం లేదు.",
          )}
        </p>
      </section>
    </AppShell>
  );
}

/* ---------- 6. Provider profile ---------- */

function AppProviderDemo({ id }: { id: string }) {
  const { tr, locale, state } = useApp();
  const m = state.merchants.find((x) => x.id === id);
  const team = state.personas.filter((p) => p.role === "technician" && p.merchantId === id);
  if (!m)
    return (
      <AppShell>
        <Top />
        <p className="app-empty">{tr("Provider not found.", "వ్యాపారి కనబడలేదు.")}</p>
      </AppShell>
    );
  const cat = m.skills[0] ?? "electrician";
  return (
    <AppShell nav={false}>
      <Top />
      <section className="app-body">
        <div className="app-profile-head">
          <span className="app-avatar lg">{initials(m.name)}</span>
          <div className="min-w-0">
            <h1 className="app-h1">{m.name}</h1>
            <span className="app-badge-sm">
              <ShieldCheck />
              {tr("Verification: PREVIEW fixture", "ధృవీకరణ: PREVIEW ప్రివ్యూ")}
            </span>
          </div>
        </div>
        <dl className="app-facts">
          <div>
            <dt>{tr("Areas", "ప్రాంతాలు")}</dt>
            <dd>{placeLabel(m.zones.join(", "), locale)}</dd>
          </div>
          <div>
            <dt>{tr("Hours", "సమయాలు")}</dt>
            <dd>{m.hours}</dd>
          </div>
          <div>
            <dt>{tr("Team", "బృందం")}</dt>
            <dd>{team.length}</dd>
          </div>
        </dl>
        <h2 className="app-h2">{tr("Services offered", "అందించే సేవలు")}</h2>
        <div className="app-pills">
          {m.skills.map((s) => (
            <span key={s}>
              {state.registry.services.find((v) => v.categoryId === s)?.names[locale] ?? s}
            </span>
          ))}
        </div>
        <h2 className="app-h2">{tr("Preview team", "ప్రివ్యూ బృందం")}</h2>
        <ul className="app-list">
          {team.map((t) => (
            <li key={t.id}>{t.name}</li>
          ))}
        </ul>
        <h2 className="app-h2">{tr("Reviews", "సమీక్షలు")}</h2>
        <p className="app-muted">
          {tr("No verified reviews yet.", "ఇంకా ధృవీకరించిన సమీక్షలు లేవు.")}
        </p>
      </section>
      <div className="app-sticky">
        <Button asChild size="lg" className="app-cta">
          <Link to="/app/book/details" search={{ category: cat, merchant: m.id, date: "" }}>
            {tr("Book now", "బుక్ చేయండి")}
          </Link>
        </Button>
      </div>
    </AppShell>
  );
}

/* ---------- 7. Booking details ---------- */

export function AppProviders({ id }: { id: string }) {
  return (
    <DemoOnly>
      <AppProvidersDemo id={id} />
    </DemoOnly>
  );
}

export function AppProvider({ id }: { id: string }) {
  return (
    <DemoOnly>
      <AppProviderDemo id={id} />
    </DemoOnly>
  );
}
