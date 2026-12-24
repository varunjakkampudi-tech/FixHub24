import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronRight } from "lucide-react";
import { servicePhoto, servicePhotoThumb } from "./service-photos";
import { Button } from "@/components/ui/button";
import { useFixHub24 } from "./context";
import { PageShell, PageTop, SearchBox, CategoryIcon, Empty, Notice } from "./shared";
import { Suspense, lazy, useEffect, useState } from "react";
import { useOptionalDemo } from "./demo-context";
import { categories } from "./locales";
import type { enabledServices } from "./location-model";
import { ProviderProfilesPanel } from "./real-extras";

// Demo-only price/provider/location surfaces load on demand so the public
// services page does not download them (or the zod-backed location model).
const ServicePrice = lazy(() => import("./demo-price").then((m) => ({ default: m.ServicePrice })));
const CityPicker = lazy(() => import("./location-ui").then((m) => ({ default: m.CityPicker })));
const SampleProviders = lazy(() =>
  import("./location-ui").then((m) => ({ default: m.SampleProviders })),
);
type DemoService = ReturnType<typeof enabledServices>[number];
export function ServicesPage({
  category,
  service,
  query = "",
}: {
  category?: string;
  service?: string;
  query?: string;
}) {
  const { t, locale, updateDraft, draft } = useFixHub24();
  const navigate = useNavigate();
  const [search, setSearch] = useState(query);
  const demo = useOptionalDemo();
  // Production uses the static service catalogue; demo rates/providers and
  // the city registry exist only in explicit local demo mode. The demo
  // catalogue loads on demand; until then the static catalogue is shown.
  const [demoServices, setDemoServices] = useState<DemoService[] | null>(null);
  const demoState = demo?.state;
  const cityId = draft.cityId ?? "tanuku";
  useEffect(() => {
    if (!demoState) return;
    let cancelled = false;
    void import("./location-model").then((m) => {
      if (!cancelled) setDemoServices(m.enabledServices(demoState, cityId));
    });
    return () => {
      cancelled = true;
    };
  }, [demoState, cityId]);
  const available =
    demo && demoServices
      ? demoServices
      : categories
          .filter((c) => ["electrician", "plumbing", "ac", "appliances"].includes(c.id))
          .map((c) => ({
            id: c.id,
            names: { "en-IN": c.en, "te-IN": c.te, "hi-IN": c.en },
            description: { "en-IN": c.desc, "te-IN": c.teDesc, "hi-IN": c.desc },
            keywords: c.keywords,
          }));
  const selected = available.find(
    (c) => c.id === (category === "appliances" ? "appliance" : category),
  );
  // An unknown category is a not-found page, not the generic catalogue:
  // its H1 must say so (and the route is already noindex).
  const invalidCategory = Boolean(category) && !selected;
  const title =
    selected?.names[locale] ?? (invalidCategory ? t("pageNotFoundTitle") : t("discover"));
  // Search matches names, descriptions and common synonyms (e.g. "leak",
  // "plumber", "air conditioner", "fridge"), not just the category name.
  // Every whitespace-separated token must match, so multi-word queries
  // narrow instead of failing on exact-phrase substring matching.
  const stopwords = new Set(["not", "no", "the", "a", "an", "in", "near", "me", "my", "is", "for", "please", "repair", "service", "services", "fix", "tanuku"]);
  const tokens = search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token && !stopwords.has(token));
  const list = category
    ? selected
      ? [selected]
      : []
    : available.filter((c) => {
        const haystack =
          `${c.id} ${c.names["en-IN"]} ${c.names["te-IN"]} ${c.description["en-IN"]} ${c.description["te-IN"]} ${"keywords" in c ? c.keywords : ""}`.toLowerCase();
        return tokens.length === 0 || tokens.some((token) => haystack.includes(token));
      });
  return (
    <PageShell>
      <main id="main" className="wrap pb-10">
        <PageTop
          title={title}
          desc={
            selected
              ? selected.description[locale]
              : invalidCategory
                ? t("pageNotFoundDesc")
                : t("discoverDesc")
          }
        />
        {demo ? (
          <Suspense fallback={null}>
            <CityPicker />
          </Suspense>
        ) : (
          <Notice>{t("preLaunchStrip")}</Notice>
        )}
        {!selected && (
          <div className="mb-8">
            <SearchBox initial={query} onSearch={setSearch} />
          </div>
        )}
        {list.length === 0 ? (
          <Empty
            title="noResults"
            desc="discoverDesc"
            action={
              <Button
                onClick={() => {
                  setSearch("");
                  navigate({ to: "/services" });
                }}
              >
                {t("clear")}
              </Button>
            }
          />
        ) : !selected ? (
          <ul className="svc-rows">
            {list.map((c) => {
              const photo = servicePhotoThumb(c.id);
              return (
                <li key={c.id}>
                  <Link to="/services/$category" params={{ category: c.id }} className="svc-row">
                    <span className="svc-thumb">
                      {photo ? (
                        <img
                          src={photo}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          width={176}
                          height={132}
                        />
                      ) : (
                        <CategoryIcon id={c.id} />
                      )}
                    </span>
                    <span className="svc-text">
                      <strong>{c.names[locale]}</strong>
                      <span>{c.description[locale]}</span>
                      <em className="svc-price">{t("quoteOnRequest")}</em>
                    </span>
                    <ChevronRight className="svc-chev" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
            <li className="svc-sample-note">{t("photosIllustrative")}</li>
          </ul>
        ) : (
          <div className="content-grid">
            {list.map((c, index) => (
              <article className="service-card" key={c.id}>
                {servicePhoto(c.id) ? (
                  <figure className="svc-hero">
                    <img
                      src={servicePhoto(c.id)}
                      alt=""
                      width={944}
                      height={704}
                      loading={index === 0 ? "eager" : "lazy"}
                      fetchPriority={index === 0 ? "high" : "auto"}
                      decoding="async"
                    />
                    <figcaption className="svc-caption">
                      <span className="svc-badges">
                        <span className="status">{t("location")}</span>
                        <span className="status">{t("cashOnCompletion")}</span>
                      </span>
                      <span className="svc-caption-title">
                        {c.names[locale]} {t("inTanuku")}
                      </span>
                      <span>{c.description[locale]}</span>
                      <small>{t("photosIllustrative")}</small>
                    </figcaption>
                  </figure>
                ) : (
                  <CategoryIcon id={c.id} />
                )}
                {demo ? (
                  <Suspense fallback={null}>
                    <ServicePrice category={c.id} compact={!selected} />
                    <SampleProviders serviceId={c.id} />
                  </Suspense>
                ) : (
                  <Notice>{t("pricingHowDesc")}</Notice>
                )}
                {selected ? (
                  <>
                    <Notice>{t("serviceInfo")}</Notice>
                    <Button asChild onClick={() => updateDraft({ service: c.id })}>
                      <Link to="/customer/book/new">
                        {t("book")}
                        <ArrowRight />
                      </Link>
                    </Button>
                    {!service && (
                      <Link
                        to="/services/$category/$service"
                        params={{ category: c.id, service: "home-service" }}
                        className="text-link mt-4 block"
                      >
                        {t("inspection")}
                        <ArrowRight size={15} />
                      </Link>
                    )}
                  </>
                ) : (
                  <Link to="/services/$category" params={{ category: c.id }} className="text-link">
                    {t("choose")}
                    <ArrowRight size={15} />
                  </Link>
                )}
              </article>
            ))}
            {selected && (
              <aside
                className="summary-panel svc-book-panel"
                aria-label={`${selected.names[locale]} — ${t("bookInTanuku")}`}
              >
                <p className="svc-panel-eyebrow">{t("tanukuLocalService")}</p>
                <h2>
                  {selected.names[locale]} — {t("bookInTanuku")}
                </h2>
                <div className="summary-row">
                  <span>{t("selectedService")}</span>
                  <strong>{selected.names[locale]}</strong>
                </div>
                <div className="summary-row">
                  <span>{t("payment")}</span>
                  <strong>{t("cashOnCompletion")}</strong>
                </div>
                <div className="summary-row">
                  <span>{t("area")}</span>
                  <strong>{t("location")}</strong>
                </div>
                <p className="mb-5 mt-4 text-sm text-muted-foreground">{t("safetyDesc")}</p>
                <Button asChild onClick={() => updateDraft({ service: selected.id })}>
                  <Link to="/customer/book/new">
                    {t("book")}
                    <ArrowRight />
                  </Link>
                </Button>
                <br />
                <Link to="/pricing" className="text-link">
                  {t("price")}
                  <ArrowRight size={15} />
                </Link>
                <br />
                <Link to="/help" className="text-link">
                  {t("help")}
                  <ArrowRight size={15} />
                </Link>
              </aside>
            )}
          </div>
        )}
        {!demo && (
          <div className="mt-10">
            <ProviderProfilesPanel />
          </div>
        )}
      </main>
    </PageShell>
  );
}
