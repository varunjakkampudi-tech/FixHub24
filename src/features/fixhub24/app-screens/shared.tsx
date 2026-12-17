import { useMemo, type ReactNode } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, CircleHelp, Home, UserRound } from "lucide-react";
import { useFixHub24 } from "../context";
import { useDemo } from "../demo-context";
import {
  calculate,
  categoriesDemo,
  money,
  type Booking,
  type Category,
  type Price,
} from "../demo-model";
import { ratesFor } from "../location-model";

type Loc = "en-IN" | "te-IN" | "hi-IN";

export const L = (locale: Loc, en: string, te: string) => (locale === "te-IN" ? te : en);

export function useApp() {
  const fx = useFixHub24();
  const demo = useDemo();
  const locale = fx.locale as Loc;
  const cityId = fx.draft.cityId ?? "tanuku";
  const city = demo.state.registry.cities.find((c) => c.id === cityId);
  return {
    ...fx,
    ...demo,
    locale,
    cityId,
    city,
    tr: (en: string, te: string) => L(locale, en, te),
  };
}

export function TaxDisclosure({ price, locale }: { price: Price; locale: Loc }) {
  const tr = (en: string, te: string) => L(locale, en, te);
  return (
    <>
      <div>
        <span>{tr("Tax", "పన్ను")}</span>
        <strong>
          {price.rates.taxConfigured
            ? money(price.tax, locale)
            : tr("Not configured", "కాన్ఫిగర్ చేయలేదు")}
        </strong>
      </div>
      {!price.rates.taxConfigured && (
        <p className="app-note">
          {tr(
            "Tax is not configured and is excluded from this estimate. Confirm any applicable amount before service.",
            "పన్ను ఇంకా కాన్ఫిగర్ చేయలేదు; ఈ అంచనాలో చేర్చలేదు. సేవకు ముందు వర్తించే మొత్తాన్ని నిర్ధారించండి.",
          )}
        </p>
      )}
    </>
  );
}

/* ---------- shell ---------- */

export function Top({
  title,
  back = true,
  right,
}: {
  title?: string;
  back?: boolean;
  right?: ReactNode;
}) {
  const router = useRouter();
  const { tr } = useApp();
  return (
    <header className="app-top">
      {back ? (
        <button
          className="app-icon-btn"
          onClick={() => router.history.back()}
          aria-label={tr("Back", "వెనుకకు")}
        >
          <ArrowLeft />
        </button>
      ) : (
        <span />
      )}
      {title && <h1 className="app-top-title">{title}</h1>}
      <span className="app-top-right">{right}</span>
    </header>
  );
}

function DemoStrip() {
  const { tr } = useApp();
  return (
    <p className="app-demo-strip" role="note">
      {tr(
        "DEMO preview · sample data, no real bookings or payments",
        "DEMO ప్రివ్యూ · నమూనా సమాచారం, నిజమైన బుకింగ్‌లు లేదా చెల్లింపులు లేవు",
      )}
    </p>
  );
}

export function AppShell({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  return (
    <div className="app-screen">
      <DemoStrip />
      <main id="main" className="app-main">
        {children}
      </main>
      {nav && <AppNav />}
    </div>
  );
}

function AppNav() {
  const { tr } = useApp();
  const items: [typeof Home, string, string][] = [
    [Home, "/app/home", tr("Home", "హోమ్")],
    [CalendarDays, "/customer/bookings", tr("Bookings", "బుకింగ్‌లు")],
    [CircleHelp, "/help", tr("Support", "సహాయం")],
    [UserRound, "/app/profile", tr("Profile", "ప్రొఫైల్")],
  ];
  return (
    <nav className="app-nav" aria-label={tr("App navigation", "యాప్ నావిగేషన్")}>
      {items.map(([I, to, label]) => (
        <Link key={to} to={to} activeProps={{ className: "active" }}>
          <I aria-hidden="true" />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function Steps({ step }: { step: 1 | 2 | 3 }) {
  const { tr } = useApp();
  const labels = [
    tr("Service", "సేవ"),
    tr("Address & time", "చిరునామా & సమయం"),
    tr("Confirm", "నిర్ధారణ"),
  ];
  return (
    <ol className="app-steps" aria-label={tr("Booking steps", "బుకింగ్ దశలు")}>
      {labels.map((l, i) => (
        <li
          key={l}
          className={i + 1 <= step ? "on" : ""}
          aria-current={i + 1 === step ? "step" : undefined}
        >
          <span>{i + 1}</span>
          {l}
        </li>
      ))}
    </ol>
  );
}

export function catOf(id: string): Category {
  const c = id === "appliances" ? "appliance" : id;
  return (categoriesDemo as string[]).includes(c) ? (c as Category) : "electrician";
}

export function usePrice(category: Category) {
  const { state, cityId } = useApp();
  return useMemo(
    () => calculate(ratesFor(state, cityId, category, category)),
    [state, cityId, category],
  );
}

/* ---------- 1. Splash ---------- */

export function initials(name: string) {
  return name
    .replace(/SAMPLE|DEMO/g, "")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
}

export const needs = [
  ["General service", "సాధారణ సేవ"],
  ["Repair", "మరమ్మత్తు"],
  ["Installation", "ఇన్‌స్టాలేషన్"],
  ["Not sure — inspect first", "ఖచ్చితంగా తెలియదు — ముందు పరిశీలన"],
] as const;

export const slots = [
  ["morning", "9 AM – 12 PM", "ఉ. 9 – మ. 12"],
  ["afternoon", "12 PM – 3 PM", "మ. 12 – 3"],
  ["evening", "3 PM – 6 PM", "మ. 3 – సా. 6"],
] as const;

export function nextDays(n: number, locale: Loc) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.now() + i * 86400000);
    return {
      iso: d.toLocaleDateString("en-CA"),
      week: d.toLocaleDateString(locale, { weekday: "short" }),
      label: d.toLocaleDateString(locale, { day: "numeric", month: "short" }),
    };
  });
}

export const flow: { keys: string[]; en: string; te: string }[] = [
  {
    keys: ["matching", "awaiting_response"],
    en: "Request sent — finding a merchant",
    te: "అభ్యర్థన పంపబడింది — వ్యాపారి కోసం వెతుకుతోంది",
  },
  { keys: ["accepted", "scheduled"], en: "Merchant accepted", te: "వ్యాపారి అంగీకరించారు" },
  { keys: ["travel"], en: "Professional on the way", te: "నిపుణుడు దారిలో ఉన్నారు" },
  {
    keys: ["arrived", "inspection", "awaiting_quote", "quote_rejected"],
    en: "Arrived · inspection & quote",
    te: "చేరారు · పరిశీలన & కోట్",
  },
  { keys: ["approved", "in_progress"], en: "Service in progress", te: "సేవ జరుగుతోంది" },
  { keys: ["complete"], en: "Completed", te: "పూర్తయింది" },
];

export function statusLabel(b: Booking, locale: Loc) {
  const f = flow.find((x) => x.keys.includes(b.status));
  if (f) return L(locale, f.en, f.te);
  return L(
    locale,
    "Closed: " + b.status.replace("_", " "),
    "ముగిసింది: " + b.status.replace("_", " "),
  );
}

export type BookSearch = { category: string; merchant: string; date: string };
