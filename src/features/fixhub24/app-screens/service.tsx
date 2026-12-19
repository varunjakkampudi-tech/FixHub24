import { useState } from "react";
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
  const [tab, setTab] = useState<"overview" | "included" | "faq">("overview");
  const name = svc?.names[locale] ?? category;
  return (
    <AppShell nav={false}>
      <div className="app-hero">
        {servicePhoto(category) && (
          <img src={servicePhoto(category)} alt="" width={944} height={704} decoding="async" />
        )}
        <span className="app-sample-badge">SAMPLE</span>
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
            {tr("Reviewed merchants (DEMO)", "సమీక్షించిన వ్యాపారులు (DEMO)")}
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
        <div className="app-tabs" role="tablist">
          {(["overview", "included", "faq"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {k === "overview"
                ? tr("Overview", "సారాంశం")
                : k === "included"
                  ? tr("What’s included", "ఏమేమి ఉంటాయి")
                  : "FAQ"}
            </button>
          ))}
        </div>
        {tab === "overview" && (
          <p className="app-muted">
            {tr(
              "A sample merchant visits, inspects the issue and shares a quote. Work starts only after you approve it.",
              "నమూనా వ్యాపారి వచ్చి సమస్యను పరిశీలించి కోట్ ఇస్తారు. మీరు ఆమోదించిన తర్వాతే పని మొదలవుతుంది.",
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
            <span>{tr("Estimated total (DEMO)", "అంచనా మొత్తం (DEMO)")}</span>
            <strong>{money(price.total, locale)}</strong>
          </div>
          <p>
            {tr(
              "Planned payment: cash on completion. DEMO only; no cash is requested or collected.",
              "ప్రతిపాదిత చెల్లింపు: సేవ పూర్తయ్యాక నగదు చెల్లింపు. DEMO మాత్రమే; నగదు అడగబడదు, వసూలు చేయబడదు.",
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
