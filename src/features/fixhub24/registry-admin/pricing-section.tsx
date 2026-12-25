import { Button } from "@/components/ui/button";
import { Notice } from "../shared";
import { PriceBreakdown } from "../demo-price";
import { calculate, type DemoState } from "../demo-model";
import { ratesFor } from "../location-model";
import type { LocationKey } from "../location-copy";
import type { FieldOption } from "./fields";
import type { PendingAction, PriceEdit } from "./section-props";

export function PricingSection({
  state,
  priceCity,
  setPriceCity,
  priceService,
  setPriceService,
  priceEdit,
  setPriceEdit,
  cityOptions,
  serviceOptions,
  locale,
  t,
  onPending,
  onError,
}: {
  state: DemoState;
  priceCity: string;
  setPriceCity: (value: string) => void;
  priceService: string;
  setPriceService: (value: string) => void;
  priceEdit: PriceEdit | null;
  setPriceEdit: (value: PriceEdit | null) => void;
  cityOptions: FieldOption[];
  serviceOptions: FieldOption[];
  locale: "en-IN" | "te-IN" | "hi-IN";
  t: (k: LocationKey) => string;
  onPending: (value: PendingAction) => void;
  onError: (value: string) => void;
}) {
  const service =
    state.registry.services.find((s) => s.id === priceService) ?? state.registry.services[0];
  const rates = service
    ? ratesFor(state, priceCity, service.id, service.pricingCategory)
    : state.policy.electrician;
  const values = priceEdit ?? {
    visit: String(rates.visit),
    labor: String(rates.labor),
    parts: String(rates.parts),
    fee: String(rates.fee),
    commissionBps: String(rates.commissionBps),
    discount: String(rates.discount),
  };
  return (
    <div className="content-grid">
      <section className="space-y-4">
        <label className="form-label">
          {t("city")}
          <select
            className="form-input mt-2"
            value={priceCity}
            onChange={(e) => {
              setPriceCity(e.target.value);
              setPriceEdit(null);
            }}
          >
            {cityOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label">
          {t("services")}
          <select
            className="form-input mt-2"
            value={priceService}
            onChange={(e) => {
              setPriceService(e.target.value);
              setPriceEdit(null);
            }}
          >
            {serviceOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {(
          [
            ["visit", "fee"],
            ["labor", "labor"],
            ["parts", "parts"],
            ["fee", "pricing"],
            ["commissionBps", "pricing"],
            ["discount", "pricing"],
          ] as const
        ).map(([k, label]) => (
          <label className="form-label block" key={k}>
            {k === "fee"
              ? locale === "te-IN"
                ? "ప్లాట్‌ఫారం రుసుము · ప్రివ్యూ ఊహ"
                : "Platform fee · preview hypothesis"
              : k === "commissionBps"
                ? locale === "te-IN"
                  ? "కమీషన్ బేసిస్ పాయింట్లు · డిఫాల్ట్ 0"
                  : "Commission basis points · default 0"
                : k === "discount"
                  ? locale === "te-IN"
                    ? "ప్రివ్యూ తగ్గింపు"
                    : "Preview discount"
                  : t(label)}
            <input
              className="form-input mt-2"
              type="number"
              min="0"
              step="0.01"
              value={values[k]}
              onChange={(e) => setPriceEdit({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
        <Notice warning>{t("collection")}</Notice>
        <Button
          onClick={() => {
            const next = {
              ...rates,
              ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)])),
            };
            try {
              calculate(next);
              onPending({
                type: "policy",
                payload: {
                  category: service?.pricingCategory ?? "electrician",
                  cityId: priceCity,
                  serviceId: service?.id ?? "electrician",
                  rates: next,
                },
              });
            } catch {
              onError(t("validation"));
            }
          }}
        >
          {t("saveChanges")}
        </Button>
      </section>
      <aside
        className="summary-panel"
        aria-label={locale === "te-IN" ? "ధర సారాంశం" : "Price summary"}
      >
        <PriceBreakdown price={calculate(rates)} merchant />
        <p>{t("fixture")}</p>
      </aside>
    </div>
  );
}
