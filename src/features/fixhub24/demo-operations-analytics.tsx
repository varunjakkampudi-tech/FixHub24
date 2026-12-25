import { categoriesDemo, money, type DemoState } from "./demo-model";
import { categoryLabel } from "./demo-copy";
import type { Locale } from "./locales";

type Props = {
  bookings: DemoState["bookings"];
  merchants: DemoState["merchants"];
  locale: Locale;
};

export function DemoOperationsAnalytics({ bookings, merchants, locale }: Props) {
  const te = locale === "te-IN";
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const completed = bookings.filter((booking) => booking.status === "complete");
  const quoted = completed.flatMap((booking) =>
    booking.approvedQuote ? [booking.approvedQuote.total] : [],
  );
  const quoteTotal = quoted.reduce((total, amount) => total + amount, 0);
  const unavailable = te ? "అందుబాటులో లేదు" : "Not available";
  const ratio = (count: number) =>
    bookings.length ? percent.format(count / bookings.length) : unavailable;
  const stats = [
    {
      label: te ? "ప్రివ్యూ బుకింగ్‌లు" : "Preview bookings",
      value: bookings.length,
    },
    {
      label: te ? "పూర్తయిన ప్రివ్యూ బుకింగ్‌ల శాతం" : "Completed share of preview bookings",
      value: ratio(completed.length),
      detail: te
        ? `${bookings.length} ప్రివ్యూ బుకింగ్‌లలో ${completed.length} పూర్తయ్యాయి`
        : `${completed.length} of ${bookings.length} preview bookings completed`,
    },
    {
      label: te
        ? "పూర్తయిన ప్రివ్యూ బుకింగ్‌ల ఆమోదిత కోట్ మొత్తం"
        : "Approved quote total for completed preview bookings",
      value: quoted.length ? money(quoteTotal, locale) : unavailable,
      detail: te
        ? `పూర్తయిన ${completed.length} బుకింగ్‌లలో ${quoted.length} ఆమోదిత కోట్‌లు ఉన్నాయి`
        : `${quoted.length} of ${completed.length} completed records have an approved quote`,
    },
    {
      label: te ? "క్రియాశీల ప్రివ్యూ వ్యాపారులు" : "Active preview merchants",
      value: merchants.filter((merchant) => merchant.status === "active").length,
    },
    {
      label: te ? "వివాదంలో ఉన్న ప్రివ్యూ బుకింగ్‌లు" : "Disputed preview bookings",
      value: bookings.filter((booking) => booking.status === "disputed").length,
    },
  ];

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">
          {te ? "స్థానిక ప్రివ్యూ గణాంకాలు" : "Local preview analytics"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {te
            ? "ఈ గణాంకాలు ప్రివ్యూ రికార్డుల నుంచే వస్తాయి. కోట్ మొత్తాలు వసూలైన చెల్లింపులు లేదా ఆదాయం కావు."
            : "These figures come from fictional records. Quote totals are not payments collected or revenue."}
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(({ label, value, detail }) => (
          <div key={label} className="service-card p-4">
            <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-2 text-2xl font-bold">{value}</dd>
            {detail && <dd className="mt-1 text-sm text-muted-foreground">{detail}</dd>}
          </div>
        ))}
      </dl>
      {bookings.length ? (
        <div className="service-card p-5">
          <h3 className="text-base font-semibold">
            {te ? "వర్గాల వారీగా ప్రివ్యూ బుకింగ్‌లు" : "Preview bookings by category"}
          </h3>
          <dl className="mt-3 space-y-3">
            {categoriesDemo.map((category) => {
              const count = bookings.filter((booking) => booking.category === category).length;
              return (
                <div key={category} className="flex justify-between gap-3 text-sm">
                  <dt>{categoryLabel(category, locale)}</dt>
                  <dd>
                    {count} ({ratio(count)})
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      ) : (
        <p>{te ? "ప్రివ్యూ బుకింగ్‌లు ఇంకా లేవు." : "No preview bookings yet."}</p>
      )}
    </section>
  );
}
