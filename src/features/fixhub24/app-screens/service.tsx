import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Check, IndianRupee, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "../demo-model";
import { enabledServices } from "../location-model";
import { servicePhoto } from "../service-photos";
import { DemoOnly } from "../not-available";
import { useApp, TaxDisclosure, Top, AppShell, catOf, usePrice } from "./shared";

function AppServiceDemo({ id }: { id: string }) {
  const { tr, locale, state, cityId, updateDraft } = useApp();
  const category = catOf(id);
  const svc = enabledServices(state, cityId).find((s) => s.categoryId === category);
  const price = usePrice(category);
  const tabs = ["overview", "included", "faq"] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]>("overview");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // APG tabs pattern: roving tabindex, Arrow/Home/End move + activate.
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    setTab(tabs[next]!);
    tabRefs.current[next]?.focus();
  };
  const name = svc?.names[locale] ?? category;
  return (
    <AppShell nav={false}>
      <div className="app-hero">
        {servicePhoto(category) && (
          <img src={servicePhoto(category)} alt="" width={944} height={704} fetchPriority="high" decoding="async" />
        )}
        <span className="app-sample-badge">PREVIEW</span>
        <Top />
      </div>
      <section className="app-body">
        <h1 className="app-h1">{name}</h1>
        <p className="app-muted">
          {tr(
            "Inspection, repair and maintenance at your home.",
            "మీ ఇంటి వద్ద తనిఖీ, మరమ్మతు, నిర్వహణ.",
          )}
        </p>
        <div className="app-badges">
          <span>
            <ShieldCheck />
            {tr("Reviewed merchants (PREVIEW)", "సమీక్షించిన వ్యాపారులు (PREVIEW)")}
          </span>
          <span>
            <IndianRupee />
            {tr("Itemised estimate", "అంశాల వారీగా అంచనా")}
          </span>
          <span>
            <Check />
            {tr("You approve quotes", "కోట్‌కు మీ ఆమోదం అవసరం")}
          </span>
        </div>
        <div
          className="app-tabs"
          role="tablist"
          aria-label={tr("Service details", "సేవా వివరాలు")}
        >
          {tabs.map((k, index) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`service-tab-${k}`}
              aria-controls="service-panel"
              aria-selected={tab === k}
              tabIndex={tab === k ? 0 : -1}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              onClick={() => setTab(k)}
            >
              {k === "overview"
                ? tr("Overview", "సారాంశం")
                : k === "included"
                  ? tr("What’s included", "ఏమేమి ఉంటాయి")
                  : "FAQ"}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          id="service-panel"
          aria-labelledby={`service-tab-${tab}`}
          tabIndex={0}
        >
        {tab === "overview" && (
          <p className="app-muted">
            {tr(
              "A preview merchant visits, inspects the issue and shares a quote. Work starts only after you approve it.",
              "ప్రివ్యూ వ్యాపారి వచ్చి సమస్యను పరిశీలించి కోట్ ఇస్తారు. మీరు ఆమోదించిన తర్వాతే పని మొదలవుతుంది.",
            )}
          </p>
        )}
        {tab === "included" && (
          <ul className="app-list">
            <li>✓ {tr("Visit and inspection", "సందర్శన, తనిఖీ")}</li>
            <li>✓ {tr("Estimated labour", "కూలీ అంచనా")}</li>
            <li>
              ✕{" "}
              {tr(
                "Parts beyond the allowance — quoted separately",
                "కేటాయింపుకు మించిన విడిభాగాలు — వేరుగా కోట్ ఇస్తారు",
              )}
            </li>
          </ul>
        )}
        {tab === "faq" && (
          <dl className="app-list">
            <dt>{tr("Can the price change?", "ధర మారవచ్చా?")}</dt>
            <dd>
              {tr(
                "Only with a new quote that you approve.",
                "మీరు ఆమోదించే కొత్త కోట్‌తో మాత్రమే.",
              )}
            </dd>
          </dl>
        )}
        </div>
        <div className="app-price-box">
          <div>
            <span>{tr("Illustrative inspection fee", "సూచన కోసం తనిఖీ రుసుము")}</span>
            <strong>{money(price.visit, locale)}</strong>
          </div>
          <div>
            <span>{tr("Estimated labour", "కూలీ అంచనా")}</span>
            <strong>{money(price.labor, locale)}</strong>
          </div>
          <div>
            <span>{tr("Parts allowance", "విడిభాగాల కోసం కేటాయింపు")}</span>
            <strong>{money(price.parts, locale)}</strong>
          </div>
          <TaxDisclosure price={price} locale={locale} />
          <div className="total">
            <span>{tr("Estimated total (PREVIEW)", "అంచనా మొత్తం (PREVIEW)")}</span>
            <strong>{money(price.total, locale)}</strong>
          </div>
          <p>
            {tr(
              "Planned payment: cash on completion. PREVIEW only; no cash is requested or collected.",
              "ప్రతిపాదిత చెల్లింపు: సేవ పూర్తయ్యాక నగదు చెల్లింపు. PREVIEW మాత్రమే; నగదు అడగబడదు, వసూలు చేయబడదు.",
            )}
          </p>
          <p>
            {tr(
              "Final quote may vary after inspection and needs your approval.",
              "తనిఖీ తరువాత తుది కోట్ మారవచ్చు; మీ ఆమోదం అవసరం.",
            )}
          </p>
        </div>
      </section>
      <div className="app-sticky">
        <Button
          asChild
          size="lg"
          className="app-cta"
          onClick={() => updateDraft({ service: category })}
        >
          <Link to="/app/providers/$id" params={{ id: category }}>
            {tr("Book", "బుక్ చేయండి")} {name}
          </Link>
        </Button>
      </div>
    </AppShell>
  );
}

/* ---------- 5. Providers ---------- */

export function AppService({ id }: { id: string }) {
  return (
    <DemoOnly>
      <AppServiceDemo id={id} />
    </DemoOnly>
  );
}
