import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice, Modal } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey, categoryLabel } from "../demo-copy";
import { calculate, money, categoriesDemo, fifthExample } from "../demo-model";
import { rolePath } from "../demo-controls";
import { DemoOnly } from "../not-available";
import { lt } from "../location-copy";

const scenarioOptions: [string, DemoKey][] = [
  ["normal", "normal"],
  ["decline", "declineScenario"],
  ["competition", "competition"],
  ["no-availability", "noAvailability"],
  ["capacity", "capacity"],
  ["quote-increase", "quoteIncrease"],
  ["duplicate", "duplicate"],
  ["timeout", "timeout"],
  ["offline", "offline"],
  ["status-error", "statusError"],
  ["expiry", "expiryScenario"],
];

function DemoPageInner() {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const d = (k: DemoKey) => dt(k, locale);
  const [scenario, setScenario] = useState("normal");
  const [confirm, setConfirm] = useState(false);
  return (
    <PageShell>
      <main id="main" className="wrap pb-10">
        <PageTop
          title={locale === "te-IN" ? "పూర్తి ప్రివ్యూ సేవా ప్రయాణం" : "End-to-End Preview"}
          desc={d("boundary")}
        />
        <div className="content-grid">
          <section>
            <h2>{locale === "te-IN" ? "ప్రాథమిక లాగిన్ పాత్రలు" : "Primary Sign-In Roles"}</h2>
            <p className="text-xs text-muted-foreground mb-4">
              {locale === "te-IN"
                ? "4 ప్రివ్యూ పాత్రలు: కస్టమర్, వ్యాపారి, సాంకేతిక నిపుణుడు, అడ్మిన్."
                : "Four PREVIEW roles: Customer, Merchant, Technician and Admin."}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
              {[
                {
                  id: "sample-c1",
                  name: locale === "te-IN" ? "కస్టమర్" : "Customer",
                  role: "customer" as const,
                  desc: locale === "te-IN" ? "సేవలను బుక్ చేయండి" : "Book & track home services",
                },
                {
                  id: "sample-m1",
                  name: locale === "te-IN" ? "వ్యాపారి" : "Merchant",
                  role: "merchant" as const,
                  desc: locale === "te-IN" ? "పని ఆఫర్‌లను స్వీకరించండి" : "Accept leads & manage jobs",
                },
                {
                  id: "sample-t1",
                  name: locale === "te-IN" ? "సాంకేతిక నిపుణుడు" : "Technician",
                  role: "technician" as const,
                  desc: locale === "te-IN" ? "కేటాయించిన పనులు చూడండి" : "View assigned jobs",
                },
                {
                  id: "sample-admin",
                  name: locale === "te-IN" ? "అడ్మిన్ (నేను)" : "Admin (Me)",
                  role: "admin" as const,
                  desc: locale === "te-IN" ? "పూర్తి సిస్టమ్ నియంత్రణ" : "System controls & logs",
                },
              ].map((p) => (
                <Button
                  key={p.id}
                  variant={demo.persona?.id === p.id ? "default" : "outline"}
                  className="h-auto p-4 flex flex-col items-start text-left justify-between"
                  asChild
                  onClick={() => demo.login(p.id)}
                >
                  <Link to={rolePath(p.role)}>
                    <strong className="text-base">{p.name}</strong>
                    <span className="text-xs opacity-80 mt-1">{p.desc}</span>
                  </Link>
                </Button>
              ))}
            </div>
            <h2 className="mt-8">{d("scenario")}</h2>
            <label htmlFor="demo-scenario" className="form-label">
              {d("scenario")}
            </label>
            <select
              id="demo-scenario"
              className="form-input"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              {scenarioOptions.map(([value, key]) => (
                <option key={value} value={value}>
                  {d(key)}
                </option>
              ))}
            </select>
            <p className="my-3 text-sm">{d("scenarioHelp")}</p>
            <Button variant="outline" onClick={() => setConfirm(true)}>
              {d("reset")}
            </Button>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link to="/customer/addresses">{lt("addresses", locale)}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/admin/cities">{lt("cities", locale)}</Link>
              </Button>
              <Button asChild variant="outline">
                <a
                  href={
                    "https://github.com/varunjakkampudi-tech/FixHub24/blob/develop/docs/fixhub24-demo-guide.md"
                  }
                  download
                >
                  {locale === "te-IN" ? "ప్రివ్యూ మార్గదర్శిని, పరీక్షల నివేదిక" : "Preview guide and test report"}
                </a>
              </Button>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link to="/communications/verify">
                  {locale === "te-IN" ? "ప్రివ్యూ ఫోన్ ధృవీకరణ" : "Preview phone verification"}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/communications/conversation">
                  {locale === "te-IN" ? "ప్రివ్యూ WhatsApp సంభాషణ" : "Preview WhatsApp conversation"}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/communications/preferences">
                  {locale === "te-IN" ? "సందేశ మార్గాల అనుమతి" : "Channel consent"}
                </Link>
              </Button>
            </div>
            <Notice>{d("remaining")}</Notice>
          </section>
          <aside className="summary-panel" aria-label={locale === "te-IN" ? "ఐదు ప్రివ్యూ ధరలు" : "Five illustrative prices"}>
            <h2>{locale === "te-IN" ? "ఐదు ప్రివ్యూ ధరలు" : "Five illustrative prices"}</h2>
            {[
              ...categoriesDemo.map((c) => ({
                label: categoryLabel(c, locale),
                rates: demo.state.policy[c],
              })),
              {
                label: locale === "te-IN" ? "ప్లంబింగ్ · ప్రివ్యూ తగ్గింపు" : "Plumbing · preview discount",
                rates: fifthExample,
              },
            ].map((p, i) => (
              <div className="demo-price-row" key={i}>
                <span>{p.label}</span>
                <strong>{money(calculate(p.rates).total, locale)}</strong>
              </div>
            ))}
            <p>{d("priceNotice")}</p>
            <Button asChild variant="outline">
              <Link to="/admin/pricing">{d("policy")}</Link>
            </Button>
          </aside>
        </div>
        <Modal
          open={confirm}
          onOpenChange={setConfirm}
          title={d("reset")}
          description={d("scenarioHelp")}
        >
          <Button
            onClick={async () => {
              await demo.reset(scenario);
              setConfirm(false);
            }}
          >
            {d("reset")}
          </Button>
        </Modal>
      </main>
    </PageShell>
  );
}

export function DemoPage() {
  return (
    <DemoOnly>
      <DemoPageInner />
    </DemoOnly>
  );
}
