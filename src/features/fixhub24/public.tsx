import { Link } from "@tanstack/react-router";
import { Suspense, lazy, useState, useSyncExternalStore } from "react";

// Auth screens are only needed on auth routes; keep them (and the whole demo
// pages module) out of the bundle public pages like pricing/help download.
const DemoAuth = lazy(() => import("./demo-pages").then((m) => ({ default: m.DemoAuth })));
const RealAuth = lazy(() => import("./real-auth").then((m) => ({ default: m.RealAuth })));
import { DEMO_MODE_ENABLED } from "./demo-mode";
import { NotAvailablePage } from "./not-available";
import { readCookieConsent, saveCookieConsent, subscribeCookieConsent } from "./cookie-consent";
import { ArrowRight, CircleHelp } from "lucide-react";
import * as Accordion from "@radix-ui/react-accordion";
import { Button } from "@/components/ui/button";
import { useFixHub24 } from "./context";
import { type MessageKey } from "./locales";
import { PageShell, PageTop, Steps, Trust, Notice, Empty, LocaleControl } from "./shared";
import { LAUNCH_SERVICE_IDS, launchService } from "./seo";
import { categories } from "./locales";
export function FAQ() {
  const { t } = useFixHub24();
  return (
    <Accordion.Root type="single" collapsible className="mb-8">
      {[1, 2, 3, 4].map((i) => (
        <Accordion.Item key={i} value={String(i)} className="border-b">
          <Accordion.Header asChild>
            <h2 className="faq-heading">
              <Accordion.Trigger className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-bold">
                {t(`faq${i}` as MessageKey)}
                <span aria-hidden="true">+</span>
              </Accordion.Trigger>
            </h2>
          </Accordion.Header>
          <Accordion.Content className="pb-5 text-sm text-muted-foreground">
            {t(`faq${i}A` as MessageKey)}
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
const publicTitles: Record<string, MessageKey> = {
  "how-it-works": "how",
  "why-fixhub24": "why",
  "service-areas": "area",
  "locations/tanuku": "location",
  partners: "partners",
  "partners/benefits": "partnerTitle",
  "partners/faq": "faq",
  about: "about",
  contact: "contact",
  help: "help",
  faq: "faq",
  safety: "safety",
  pricing: "price",
  download: "download",
  privacy: "privacy",
  terms: "terms",
  "cancellation-policy": "cancelPolicy",
  "refund-policy": "refund",
  "merchant-terms": "termsMerchant",
  cookies: "cookies",
  accessibility: "accessibility",
  "service-unavailable": "unavailableTitle",
};
export function PublicPage({ page }: { page: string }) {
  const { t } = useFixHub24();
  const [saved, setSaved] = useState(false);
  const storedAnalytics = useSyncExternalStore(
    subscribeCookieConsent,
    () => readCookieConsent()?.analytics ?? false,
    () => false,
  );
  const [analyticsChoice, setAnalyticsChoice] = useState<boolean | null>(null);
  const analytics = analyticsChoice ?? storedAnalytics;
  const title = t(publicTitles[page] ?? "help");
  const legal = [
    "privacy",
    "terms",
    "cancellation-policy",
    "refund-policy",
    "merchant-terms",
  ].includes(page);
  // Proprietor draft copy per policy. Every legal page stays labelled
  // "owner self-approval pending; not reviewed by licensed counsel" until
  // the owner fills the bracketed placeholders and records self-approval;
  // no counsel review is claimed anywhere in this copy.
  const legalScope: Record<string, MessageKey> = {
    privacy: "legalScopePrivacy",
    terms: "legalScopeTerms",
    "cancellation-policy": "legalScopeCancellation",
    "refund-policy": "legalScopeRefund",
    "merchant-terms": "legalScopeMerchant",
  };
  const legalSections: Record<string, MessageKey[]> = {
    terms: [
      "legalTerms1",
      "legalTerms2",
      "legalTerms3",
      "legalTerms4",
      "legalTerms5",
      "legalTerms6",
      "legalTerms7",
      "legalTerms8",
    ],
    privacy: [
      "legalPrivacy1",
      "legalPrivacy2",
      "legalPrivacy3",
      "legalPrivacy4",
      "legalPrivacy5",
      "legalPrivacy6",
      "legalPrivacy7",
    ],
    "cancellation-policy": [
      "legalCancel1",
      "legalCancel2",
      "legalCancel3",
      "legalCancel4",
      "legalCancel5",
      "legalCancel6",
    ],
    "refund-policy": [
      "legalRefund1",
      "legalRefund2",
      "legalRefund3",
      "legalRefund4",
      "legalRefund5",
      "legalRefund6",
    ],
    "merchant-terms": [
      "legalMerchant1",
      "legalMerchant2",
      "legalMerchant3",
      "legalMerchant4",
      "legalMerchant5",
      "legalMerchant6",
      "legalMerchant7",
      "legalMerchant8",
    ],
  };
  return (
    <PageShell>
      <main id="main">
        <div className="wrap">
          <PageTop
            title={title}
            desc={
              legal
                ? t("legalDraft")
                : page === "about"
                  ? t("aboutDesc")
                  : page.includes("partner")
                    ? t("partnerDesc")
                    : page === "contact"
                      ? t("contactDesc")
                      : page === "service-areas" || page === "locations/tanuku"
                        ? t("areasDesc")
                        : t("helpDesc")
            }
          />
        </div>
        {page === "how-it-works" ? (
          <Steps />
        ) : page === "why-fixhub24" || page === "safety" ? (
          <Trust />
        ) : (
          <div className="wrap prose-content">
            {legal ? (
              <>
                <Notice warning>
                  {t("legalDraft")} — {t("legalDesc")} {t("legalEntityPending")}
                </Notice>
                <h2>{t("policyScope")}</h2>
                <p>{t(legalScope[page] ?? "legalScopeTerms")}</p>
                {(legalSections[page] ?? []).map((key) => (
                  <section key={key}>
                    <h2>{t(`${key}Title` as MessageKey)}</h2>
                    <p>{t(key)}</p>
                  </section>
                ))}
                <p>{t("legalCashNote")}</p>
                <p>{t("legalDisputeNote")}</p>
                <h2>{t("policyReview")}</h2>
                <p>{t("legalDesc")}</p>
                <Link className="text-link" to="/help">
                  {t("help")}
                  <ArrowRight size={16} />
                </Link>
              </>
            ) : page === "cookies" ? (
              <>
                <Notice>{t("cookieHelp")}</Notice>
                <label className="mb-5 flex min-h-11 items-center justify-between gap-4">
                  {t("essential")}
                  <input type="checkbox" checked disabled className="size-5 accent-primary" />
                </label>
                <label className="mb-5 flex min-h-11 items-center justify-between gap-4">
                  {t("analytics")}
                  <input
                    type="checkbox"
                    checked={analytics}
                    onChange={(e) => setAnalyticsChoice(e.target.checked)}
                    className="size-5 accent-primary"
                  />
                </label>
                <Button
                  onClick={() => {
                    saveCookieConsent(analytics);
                    setSaved(true);
                  }}
                >
                  {t("cookieSave")}
                </Button>
                {saved && (
                  <div className="mt-5">
                    <Notice>{t("cookieSaved")}</Notice>
                  </div>
                )}
              </>
            ) : page === "pricing" ? (
              <>
                <h2>{t("pricingHowTitle")}</h2>
                <p>{t("pricingHowDesc")}</p>
                <Notice>
                  {t("quoteBeforeWork")} · {t("cashOnCompletion")}
                </Notice>
                <h2>{t("seoPricingStepsTitle")}</h2>
                <ol>
                  <li>{t("seoPricingStep1")}</li>
                  <li>{t("seoPricingStep2")}</li>
                  <li>{t("seoPricingStep3")}</li>
                </ol>
                <h2>{t("seoTrustTitle")}</h2>
                <p>{t("seoTrustDesc")}</p>
                <p>{t("serviceInfo")}</p>
                <Button asChild>
                  <Link to="/services">{t("services")}</Link>
                </Button>
              </>
            ) : page === "contact" ? (
              <>
                <h2>{t("seoWhatsAppTitle")}</h2>
                <p>{t("seoWhatsAppDesc")}</p>
                <Button asChild>
                  <Link to="/customer/support">{t("help")}</Link>
                </Button>
              </>
            ) : page === "download" ? (
              <>
                <h2>{t("appTitle")}</h2>
                <p>{t("appDesc")}</p>
                <Notice>{t("coming")}</Notice>
                <Button asChild>
                  <Link to="/services">
                    {t("services")}
                    <ArrowRight />
                  </Link>
                </Button>
              </>
            ) : page === "about" ? (
              <>
                <h2>{t("made")}</h2>
                <p>{t("aboutDesc")}</p>
                <p>{t("safetyDesc")}</p>
                <Button asChild>
                  <Link to="/services">{t("services")}</Link>
                </Button>
              </>
            ) : page === "accessibility" ? (
              <>
                <h2>{t("accessibility")}</h2>
                <p>{t("accessDesc")}</p>
                <h2>{t("language")}</h2>
                <LocaleControl />
                <p className="mt-4">{t("languageHelp")}</p>
                <Link to="/contact" className="text-link">
                  {t("contact")}
                </Link>
              </>
            ) : page === "service-areas" || page === "locations/tanuku" ? (
              <>
                <Notice>{t("areasDesc")}</Notice>
                <h2>
                  {t("location")} · {t("state")}
                </h2>
                <h2>{t("seoAreaServicesTitle")}</h2>
                <ul>
                  {LAUNCH_SERVICE_IDS.map((id) => {
                    const service = categories.find((c) => c.id === id)!;
                    return (
                      <li key={id}>
                        <Link
                          className="text-link"
                          to="/locations/tanuku/$service"
                          params={{ service: id }}
                        >
                          {t("seoTanukuServiceTitle")} · {service.en} / {service.te}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <h2>{t("seoTrustTitle")}</h2>
                <p>{t("seoTrustDesc")}</p>
                <Button asChild>
                  <Link to="/services">{t("services")}</Link>
                </Button>
              </>
            ) : page.startsWith("partners") ? (
              <>
                <Notice>{t("onboardDesc")}</Notice>
                <h2>{t("partnerTitle")}</h2>
                <p>{t("partnerDesc")}</p>
                <div className="flex flex-wrap gap-3">
                  <Button asChild>
                    <Link to="/merchant/onboarding">
                      {t("onboard")}
                      <ArrowRight />
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/merchant">{t("merchant")}</Link>
                  </Button>
                </div>
                <h2>{t("faq")}</h2>
                <FAQ />
              </>
            ) : page === "service-unavailable" ? (
              <Empty
                title="unavailableTitle"
                desc="unavailableDesc"
                action={
                  <Button asChild>
                    <Link to="/services">{t("retry")}</Link>
                  </Button>
                }
              />
            ) : (
              <>
                <FAQ />
                <div className="specific-banner">
                  <CircleHelp className="specific-icon" />
                  <div>
                    <h3>{t("specific")}</h3>
                    <p>{t("contactDesc")}</p>
                  </div>
                  <Button asChild>
                    <Link to="/contact">
                      {t("contact")}
                      <ArrowRight />
                    </Link>
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </PageShell>
  );
}
export function AuthPage({ mode = "sign-in" }: { mode?: string }) {
  const { t } = useFixHub24();
  if (mode === "sign-in" || mode.includes("register"))
    return (
      <Suspense fallback={null}>
        <RealAuth mode={mode} />
      </Suspense>
    );
  // Password/OTP recovery screens have no real API flow yet.
  if (!DEMO_MODE_ENABLED) return <NotAvailablePage title={t("signin")} />;
  return (
    <Suspense fallback={null}>
      <DemoAuth mode={mode} />
    </Suspense>
  );
}

export function TanukuServicePage({ serviceId }: { serviceId: string }) {
  const { t, locale } = useFixHub24();
  const service = launchService(serviceId);
  if (!service)
    return (
      <PageShell>
        <main id="main" className="wrap">
          <PageTop title={t("pageNotFoundTitle")} desc={t("pageNotFoundDesc")} />
          <Empty
            title="unavailableTitle"
            desc="unavailableDesc"
            action={
              <Button asChild>
                <Link to="/locations/tanuku">{t("location")}</Link>
              </Button>
            }
          />
        </main>
      </PageShell>
    );
  const name = locale === "te-IN" ? service.te : service.en;
  return (
    <PageShell>
      <main id="main">
        <div className="wrap">
          <PageTop
            title={`${name} · ${t("seoTanukuServiceTitle")}`}
            desc={t("seoTanukuServiceDesc")}
          />
        </div>
        <div className="wrap prose-content">
          <Notice>{t("preLaunchStrip")}</Notice>
          <h2>{t("seoHowBookingWorks")}</h2>
          <ol>
            <li>{t("seoPricingStep1")}</li>
            <li>{t("seoPricingStep2")}</li>
            <li>{t("seoPricingStep3")}</li>
          </ol>
          <h2>{t("seoTrustTitle")}</h2>
          <p>{t("seoTrustDesc")}</p>
          <h2>{t("seoWhatsAppTitle")}</h2>
          <p>{t("seoWhatsAppDesc")}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/services/$category" params={{ category: service.id }}>
                {name}
                <ArrowRight />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/pricing">{t("price")}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/locations/tanuku">{t("location")}</Link>
            </Button>
          </div>
        </div>
      </main>
    </PageShell>
  );
}
