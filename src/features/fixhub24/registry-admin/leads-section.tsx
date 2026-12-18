import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { DemoBookingDetail } from "../demo-pages";
import { money } from "../demo-model";
import type { DemoState } from "../demo-model";
import { eligibility, offerState, placeLabel } from "../location-model";
import { lt, type LocationKey } from "../location-copy";
import { statusLabel, categoryLabel } from "../demo-copy";
import type { FieldOption } from "./fields";
import type { FilterRenderer } from "./section-props";

export function LeadsSection({
  state,
  id,
  page,
  query,
  city,
  setCity,
  merchant,
  setMerchant,
  category,
  setCategory,
  status,
  setStatus,
  from,
  setFrom,
  to,
  setTo,
  selected,
  setSelected,
  cityOptions,
  locale,
  t,
  filter,
}: {
  state: DemoState;
  id?: string;
  page: string;
  query: string;
  city: string;
  setCity: (value: string) => void;
  merchant: string;
  setMerchant: (value: string) => void;
  category: string;
  setCategory: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  from: string;
  setFrom: (value: string) => void;
  to: string;
  setTo: (value: string) => void;
  selected: string;
  setSelected: (value: string) => void;
  cityOptions: FieldOption[];
  locale: "en-IN" | "te-IN" | "hi-IN";
  t: (k: LocationKey) => string;
  filter: FilterRenderer;
}) {
  const leadRecords = state.bookings.filter(
    (b) =>
      (!id || !page.includes("lead") || b.id === id) &&
      (!city || (b.cityId ?? b.location?.cityId ?? "tanuku") === city) &&
      (!merchant || b.merchantId === merchant || b.offers.includes(merchant)) &&
      (!category || b.category === category) &&
      (!status || b.status === status) &&
      (!from || b.date >= from) &&
      (!to || b.date <= to) &&
      `${b.id} ${b.zone} ${b.problem}`.toLowerCase().includes(query.toLowerCase()),
  );
  const lead = leadRecords.find((b) => b.id === selected) ?? leadRecords[0];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
        {filter("city", city, setCity, cityOptions)}
        {filter(
          "merchants",
          merchant,
          setMerchant,
          state.merchants.map((m) => ({ value: m.id, label: m.name })),
        )}
        {filter(
          "categories",
          category,
          setCategory,
          state.registry.categories.map((c) => ({ value: c.id, label: c.names[locale] })),
        )}
        {filter(
          "status",
          status,
          setStatus,
          [...new Set(state.bookings.map((b) => b.status))].map((v) => ({
            value: v,
            label: statusLabel(v, locale),
          })),
        )}
        <label className="form-label">
          {t("fromDate")}
          <input
            className="form-input mt-2"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="form-label">
          {t("toDate")}
          <input
            className="form-input mt-2"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <div className="demo-master-detail">
        <div className="demo-job-list">
          {leadRecords.map((b) => (
            <Button
              key={b.id}
              className="demo-job-button"
              variant={lead?.id === b.id ? "secondary" : "outline"}
              onClick={() => setSelected(b.id)}
            >
              <span>
                <strong>
                  {b.id} · {placeLabel(b.cityName ?? "Tanuku", locale)}
                </strong>
                <span>
                  {categoryLabel(b.category, locale)} · {statusLabel(b.status, locale)}
                </span>
                <span>
                  {placeLabel(b.zone, locale)} · {b.date} · {money(b.estimate.total, locale)}
                </span>
              </span>
            </Button>
          ))}
          {!leadRecords.length && <p>{t("noData")}</p>}
        </div>
        {lead && (
          <section className="min-w-0">
            <Button asChild variant="outline">
              <Link to="/admin/leads/$id" params={{ id: lead.id }}>
                {t("details")}
              </Link>
            </Button>
            <h3 className="mt-4">{t("dispatch")}</h3>
            <div className="space-y-2 my-4">
              {state.merchants.map((m) => {
                const reasons = eligibility(state, m, {
                  category: lead.category,
                  zone: lead.zone,
                  slot: lead.slot,
                  date: lead.date,
                  serviceId: lead.serviceId,
                  location: lead.location,
                });
                return (
                  <div className="border-b py-3" key={m.id}>
                    <strong>{m.name}</strong>
                    <p>{reasons.length ? reasons.map((r) => t(r)).join(" · ") : t("eligible")}</p>
                    {lead.offers.includes(m.id) && (
                      <p>{lt(offerState(lead, m.id) as LocationKey, locale)}</p>
                    )}
                  </div>
                );
              })}
            </div>
            <DemoBookingDetail key={lead.id} booking={lead} />
          </section>
        )}
      </div>
    </>
  );
}
