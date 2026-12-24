import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, MapPin, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "../demo-model";
import { enabledServices, formattedAddress } from "../location-model";
import { servicePhoto } from "../service-photos";
import { DemoOnly } from "../not-available";
import {
  L,
  useApp,
  TaxDisclosure,
  Top,
  AppShell,
  Steps,
  catOf,
  usePrice,
  type BookSearch,
  slots,
} from "./shared";

function AppBookConfirmDemo({ search }: { search: BookSearch }) {
  const { tr, locale, state, cityId, persona, draft, act, login, busy } = useApp();
  const navigate = useNavigate();
  const category = catOf(search.category);
  const price = usePrice(category);
  const svc = enabledServices(state, cityId).find((s) => s.categoryId === category);
  const address = state.registry.addresses.find((a) => a.id === draft.addressId);
  const submission = useRef<string | null>(null);
  const [error, setError] = useState("");
  const slot = slots.find((s) => s[0] === draft.time);
  async function confirm() {
    if (busy) return;
    if (!address || !draft.date)
      return setError(tr("Please choose an address and date.", "చిరునామా, తేదీ ఎంచుకోండి."));
    if (persona?.role !== "customer") login("sample-c1");
    submission.current ??= crypto.randomUUID();
    const locality = state.registry.localities.find((l) => l.id === address.localityId);
    const r = await act({
      type: "create",
      id: submission.current,
      payload: {
        category,
        cityId,
        serviceId: svc?.id ?? category,
        location: address,
        zone: locality?.names["en-IN"] ?? "Tanuku",
        problem: draft.problem || category,
        date: draft.date,
        slot: draft.time,
        priceVersion: price.rates.version,
        priceTotal: price.total,
      },
    });
    if (!r.ok) {
      submission.current = null;
      return setError(
        tr("Couldn’t send the request. Try again.", "అభ్యర్థన పంపలేకపోయాం. మళ్లీ ప్రయత్నించండి.") +
          ` (${r.code})`,
      );
    }
    navigate({ to: "/app/track/$id", params: { id: r.bookingId ?? "" } });
  }
  return (
    <AppShell nav={false}>
      <Top title={tr("Confirm booking", "బుకింగ్ నిర్ధారణ")} />
      <section className="app-body">
        <Steps step={3} />
        <div className="app-summary">
          {servicePhoto(category) && (
            <img
              src={servicePhoto(category)}
              alt=""
              width={944}
              height={704}
              loading="lazy"
              decoding="async"
            />
          )}
          <div className="min-w-0">
            <strong>{svc?.names[locale]}</strong>
            <span className="app-muted">{draft.problem}</span>
          </div>
        </div>
        <ul className="app-rows">
          <li>
            <CalendarDays />
            {draft.date} · {slot ? L(locale, slot[1], slot[2]) : ""}
          </li>
          <li>
            <MapPin />
            {address ? formattedAddress(address, state, locale) : "—"}
          </li>
        </ul>
        <div className="app-price-box">
          <div>
            <span>{tr("Inspection / visit", "తనిఖీ / సందర్శన")}</span>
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
          {price.fee > 0 && (
            <div>
              <span>{tr("Platform fee", "ప్లాట్‌ఫారం రుసుము")}</span>
              <strong>{money(price.fee, locale)}</strong>
            </div>
          )}
          {price.discount > 0 && (
            <div>
              <span>{tr("Discount", "తగ్గింపు")}</span>
              <strong>−{money(price.discount, locale)}</strong>
            </div>
          )}
          <TaxDisclosure price={price} locale={locale} />
          <div className="total">
            <span>{tr("Estimated total (PREVIEW)", "అంచనా మొత్తం (PREVIEW)")}</span>
            <strong>{money(price.total, locale)}</strong>
          </div>
        </div>
        <p className="app-note">
          {tr(
            "Planned payment: cash on completion. PREVIEW only; no cash is requested or collected.",
            "ప్రతిపాదిత చెల్లింపు: సేవ పూర్తయ్యాక నగదు చెల్లింపు. PREVIEW మాత్రమే; నగదు అడగబడదు, వసూలు చేయబడదు.",
          )}
        </p>
        <p className="app-note">
          <ShieldCheck aria-hidden="true" />
          {tr(
            "A merchant must accept first. Any final price needs your approval.",
            "ముందు వ్యాపారి అంగీకరించాలి. తుది కోట్‌కు మీ ఆమోదం అవసరం.",
          )}
        </p>
        {error && (
          <p className="app-error" role="alert">
            {error}
          </p>
        )}
      </section>
      <div className="app-sticky">
        <Button size="lg" className="app-cta" disabled={busy} onClick={confirm}>
          {busy ? tr("Sending…", "పంపుతోంది…") : tr("Send PREVIEW request", "PREVIEW అభ్యర్థన పంపండి")}
        </Button>
        <p className="app-small">
          {tr("By confirming you agree to the", "నిర్ధారించడం ద్వారా మీరు అంగీకరిస్తున్నారు:")}{" "}
          <Link to="/terms" className="text-link">
            {tr("Terms", "నిబంధనలు")}
          </Link>
        </p>
      </div>
    </AppShell>
  );
}

/* ---------- 10. Tracking ---------- */

export function AppBookConfirm({ search }: { search: BookSearch }) {
  return (
    <DemoOnly>
      <AppBookConfirmDemo search={search} />
    </DemoOnly>
  );
}
