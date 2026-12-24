import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey, categoryLabel, eventLabel } from "../demo-copy";
import { PriceBreakdown } from "../demo-price";
import { calculate, categoriesDemo, type Role, type Rates, type Category } from "../demo-model";
import { placeLabel } from "../location-model";

export function PricingPanel() {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const d = (k: DemoKey) => dt(k, locale);
  const [cat, setCat] = useState<Category>("electrician");
  const [rates, setRates] = useState<Rates>({ ...demo.state.policy.electrician });
  const fields: [keyof Rates, DemoKey][] = [
    ["visit", "visit"],
    ["labor", "labor"],
    ["parts", "parts"],
    ["fee", "fee"],
    ["discount", "discount"],
    ["commissionBps", "deduction"],
    ["taxBps", "tax"],
  ];
  let price;
  try {
    price = calculate(rates);
  } catch {
    price = null;
  }
  return (
    <>
      <h2 className="text-2xl mb-3">{d("policy")}</h2>
      <p className="mb-6 text-muted-foreground">{d("hypothesis")}</p>
      <div className="content-grid">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            demo.act({ type: "policy", payload: { category: cat, rates } });
          }}
        >
          <label className="form-label" htmlFor="policy-category">
            {d("services")}
          </label>
          <select
            id="policy-category"
            className="form-input"
            value={cat}
            onChange={(e) => {
              const c = e.target.value as Category;
              setCat(c);
              setRates({ ...demo.state.policy[c] });
            }}
          >
            {categoriesDemo.map((c) => (
              <option value={c} key={c}>
                {categoryLabel(c, locale)}
              </option>
            ))}
          </select>
          <div className="demo-form-pair mt-4">
            {fields.map(([key, label]) => (
              <label className="form-label" key={key}>
                {d(label)}
                {key.includes("Bps") ? " · bps (100 = 1%)" : ""}
                <input
                  className="form-input"
                  type="number"
                  min="0"
                  step={key.includes("Bps") ? "1" : "0.01"}
                  value={Number(rates[key])}
                  onChange={(e) => setRates({ ...rates, [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <label className="flex min-h-11 items-center gap-3 my-4">
            <input
              type="checkbox"
              checked={rates.taxConfigured}
              onChange={(e) => setRates({ ...rates, taxConfigured: e.target.checked })}
            />
            {d("tax")} ·{" "}
            {locale === "te-IN"
              ? "చూపించిన పన్ను రేటును స్పష్టంగా ప్రారంభించండి"
              : "Explicitly enable the displayed tax rate"}
          </label>
          <Notice>
            {locale === "te-IN"
              ? "మార్పులు కొత్త అంచనాలకు వర్తిస్తాయి. ఉన్న కోట్‌లకు వాటి మూల వెర్షన్, ఆమోదించిన మొత్తాలు అలాగే ఉంటాయి."
              : "Changes apply to new estimates. Existing quotes retain their source version and approved amounts."}
          </Notice>
          <Button disabled={demo.busy || !price || demo.persona?.role !== "admin"} type="submit">
            {d("save")}
          </Button>
          {demo.error && <Notice error>{demo.error}</Notice>}
        </form>
        <aside className="summary-panel" aria-label={d("total")}>
          {price ? (
            <PriceBreakdown price={price} merchant />
          ) : (
            <Notice error>{d("invalidPrice")}</Notice>
          )}
        </aside>
      </div>
    </>
  );
}

export function AvailabilityPanel({ role }: { role: Role }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  if (role === "technician")
    return (
      <>
        <label className="form-label">
          {dt("available", locale)}
          <select
            className="form-input"
            value={demo.persona?.unavailable ? "unavailable" : "active"}
            onChange={(e) =>
              demo.act({ type: "availability", payload: { status: e.target.value } })
            }
          >
            <option value="active">{dt("active", locale)}</option>
            <option value="unavailable">{dt("unavailable", locale)}</option>
          </select>
        </label>
      </>
    );
  return (
    <div className="demo-example-grid">
      {demo.state.merchants
        .filter(
          (m) => role === "admin" || role === "operations" || m.id === demo.persona?.merchantId,
        )
        .map((m) => (
          <article className="service-card" key={m.id}>
            <h2>{m.name}</h2>
            <p>{placeLabel(m.zones.join(" · "), locale)} · PREVIEW</p>
            <p>{m.skills.map((c) => categoryLabel(c, locale)).join(" · ")}</p>
            <p>
              {m.hours} · {dt("capacity", locale)}: {m.capacity}
            </p>
            <label className="form-label">
              {dt("available", locale)}
              <select
                className="form-input"
                value={m.status}
                onChange={(e) =>
                  demo.act({
                    type: "availability",
                    payload: { merchantId: m.id, status: e.target.value },
                  })
                }
              >
                {(["active", "unavailable", "pending", "suspended"] as const).map((s) => (
                  <option value={s} key={s}>
                    {dt(s, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              {dt("capacity", locale)}
              <input
                type="number"
                className="form-input"
                min="0"
                value={m.capacity}
                onChange={(e) =>
                  demo.act({
                    type: "availability",
                    payload: {
                      merchantId: m.id,
                      status: m.status,
                      capacity: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
            {demo.state.personas
              .filter((p) => p.merchantId === m.id && p.role === "technician")
              .map((p) => (
                <p key={p.id}>{p.name}</p>
              ))}
          </article>
        ))}
    </div>
  );
}

export function AuditPanel() {
  const demo = useDemo();
  const { locale } = useFixHub24();
  return (
    <>
      <h2>{dt("audit", locale)}</h2>
      <ul className="demo-notifications">
        {demo.state.audit
          .slice()
          .reverse()
          .map((e) => (
            <li key={e.id}>
              <strong>{eventLabel(e.event, locale)}</strong>
              <span>
                {e.actor} · {e.bookingId}
              </span>
              <time>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(e.at)}
              </time>
            </li>
          ))}
      </ul>
      {!demo.state.audit.length && <p>{dt("empty", locale)}</p>}
      {demo.state.tickets.map((t) => (
        <p key={t.id}>
          {t.id} · {t.message}
        </p>
      ))}
      {demo.state.reviews.map((r) => (
        <p key={r.id}>{r.label}</p>
      ))}
    </>
  );
}
