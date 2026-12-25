import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  House,
  BriefcaseBusiness,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import technicianImage640 from "@/assets/fixhub24-technician-640.webp";
import technicianImage960 from "@/assets/fixhub24-technician-960.webp";
import technicianImage1024 from "@/assets/fixhub24-technician-1024.webp";
import technicianImage1280 from "@/assets/fixhub24-technician-1280.webp";
import { useFixHub24 } from "./context";
import { useOptionalDemo } from "./demo-context";
import { PageShell, SearchBox, CategoryGrid, Steps, Trust, Brand, CategoryIcon } from "./shared";
export function HomePage() {
  const { t, locale, draft } = useFixHub24();
  const demo = useOptionalDemo();
  const city = demo?.state.registry.cities.find((c) => c.id === (draft.cityId ?? "tanuku"));
  const navigate = useNavigate();
  return (
    <PageShell>
      <main id="main">
        <section className="hero">
          <div className="wrap hero-inner">
            <div className="hero-copy">
              <span className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                {t("location")}, {t("state")}
              </span>
              <div className="hero-title-row">
                <h1>
                  {t("hero1")}{" "}
                  <br />
                  {t("hero2")}{" "}
                  <em>{city?.names[locale] ?? t("hero3")}</em>
                </h1>
                <Button asChild className="hero-book-now">
                  <Link to="/customer/book/new">{t("bookingBookNow")}</Link>
                </Button>
              </div>
              <SearchBox
                locationLabel={city?.names[locale] ?? t("location")}
                onSearch={(q) => navigate({ to: "/search", search: { q } })}
              />
              <div className="hero-chips">
                {(
                  [
                    ["plumbing", locale === "te-IN" ? "ప్లంబర్" : "Plumber"],
                    ["electrician", locale === "te-IN" ? "ఎలక్ట్రీషియన్" : "Electrician"],
                    ["ac", locale === "te-IN" ? "ఏసీ మరమ్మతు" : "AC Repair"],
                    ["appliances", locale === "te-IN" ? "ఉపకరణాల మరమ్మతు" : "Appliance Repair"],
                  ] as const
                ).map(([id, label]) => (
                  <Link key={id} to="/services/$category" params={{ category: id }}>
                    {label}
                  </Link>
                ))}
              </div>
              {demo && (
                <Link className="text-link" to="/app">
                  {t("appPreviewLink")}
                  <ArrowRight size={15} />
                </Link>
              )}
            </div>
            <figure className="hero-frame">
              <span className="hero-badge">
                {t("location")}, {locale === "te-IN" ? "ఆం.ప్ర." : "AP"}
              </span>
              <img
                className="hero-photo"
                src={technicianImage960}
                srcSet={`${technicianImage640} 640w, ${technicianImage960} 960w, ${technicianImage1024} 1024w, ${technicianImage1280} 1280w`}
                sizes="(max-width: 820px) calc(100vw - 32px), 560px"
                alt={t("heroAlt")}
                width={1536}
                height={1024}
                fetchPriority="high"
                decoding="async"
              />
            </figure>
          </div>
        </section>
        <section className="wrap section">
          <div className="section-heading">
            <h2>{t("popular")}</h2>
            <Link to="/services" className="text-link">
              {t("allServices")}
              <ArrowRight size={15} />
            </Link>
          </div>
          <CategoryGrid />
          <div className="specific-banner">
            <House className="specific-icon" aria-hidden="true" />
            <div>
              <h3>{t("specific")}</h3>
              <p>{t("specificDesc")}</p>
            </div>
            <Button asChild>
              <Link to="/customer/book/new">
                {t("find")}
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </section>
        <Steps />
        <Trust />
        <section className="wrap section" aria-labelledby="diff-title">
          <div className="center-heading">
            <h2 id="diff-title">{t("diffTitle")}</h2>
            <p>{t("diffDesc")}</p>
          </div>
          <div className="diff-grid">
            {(
              [
                ["diffVerified", "diffVerifiedDesc"],
                ["diffQuote", "diffQuoteDesc"],
                ["diffCod", "diffCodDesc"],
                ["diffTelugu", "diffTeluguDesc"],
                ["diffDispatch", "diffDispatchDesc"],
                ["diffWhatsApp", "diffWhatsAppDesc"],
              ] as const
            ).map(([title, desc]) => (
              <article className="diff-card" key={title}>
                <h3>{t(title)}</h3>
                <p>{t(desc)}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="wrap section">
          <div className="partner-band">
            <BriefcaseBusiness className="partner-art" aria-hidden="true" />
            <div>
              <h2>{t("partnerTitle")}</h2>
              <p>{t("partnerDesc")}</p>
            </div>
            <Button asChild variant="partner">
              <Link to="/partners">
                {t("join")}
                <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="app-section">
            <div>
              <h2>{t("appTitle")}</h2>
              <p>{t("appDesc")}</p>
              <div className="flex flex-wrap items-center gap-4">
                <span className="status" data-status="pending">
                  <Smartphone size={15} />
                  {t("coming")}
                </span>
                <Link className="text-link" to="/download">
                  {t("appMore")}
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>
            <div className="app-device" aria-hidden="true">
              <div className="phone">
                <Brand />
                <div className="mt-4 text-center text-xs font-bold">{t("specific")}</div>
                <div className="phone-grid">
                  {["electrician", "plumbing", "ac", "painting", "cleaning", "carpentry"].map(
                    (id) => (
                      <CategoryIcon key={id} id={id} />
                    ),
                  )}
                </div>
              </div>
              <div className="max-w-36">
                <Smartphone size={36} className="mb-3 text-primary" />
                <p className="text-xs">{t("coming")}</p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </PageShell>
  );
}
