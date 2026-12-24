import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey, categoryLabel } from "../demo-copy";
import { PriceBreakdown } from "../demo-price";
import { calculate, categoriesDemo } from "../demo-model";
import { DemoWorkspace, RoleGate } from "./shared";

export function DemoOnboarding({ step = 0 }: { step?: number }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const d = (k: DemoKey) => dt(k, locale);
  const navigate = useNavigate();
  const keys: DemoKey[] = [
    "business",
    "displayName",
    "services",
    "zone",
    "hours",
    "policy",
    "team",
    "verification",
    "submitted",
  ];
  const routes = [
    "/merchant/onboarding/business",
    "/merchant/onboarding/identity",
    "/merchant/onboarding/services",
    "/merchant/onboarding/coverage",
    "/merchant/onboarding/hours",
    "/merchant/onboarding/pricing",
    "/merchant/onboarding/team",
    "/merchant/onboarding/documents",
    "/merchant/onboarding/review",
  ] as const;
  const current = keys[Math.min(step, 8)] ?? "business";
  const prefix = `${demo.persona?.id ?? ""}:`;
  const [value, setValue] = useState(demo.state.onboarding[prefix + current] ?? "");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  return (
    <PageShell role="merchant">
      <DemoWorkspace role="merchant">
        <RoleGate role="merchant">
          <PageTop title={d("onboard")} desc={d("registrationNotice")} />
          <div className="content-grid">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (step < 7 && !value.trim()) {
                  setError(d("required"));
                  return;
                }
                const r = await demo.act({
                  type: "onboard",
                  payload: { [current]: value, ...(step >= 8 ? { submitted: "yes" } : {}) },
                });
                if (r.ok) {
                  if (step >= 8) setDone(true);
                  else
                    navigate({
                      to: routes[Math.min(step + 1, 8)] ?? "/merchant/onboarding/review",
                    });
                }
              }}
            >
              <div className="wizard-progress">
                {keys.map((_, i) => (
                  <span key={i} className={i <= step ? "done" : ""} />
                ))}
              </div>
              <h2>
                {d(current)} · {Math.min(step + 1, 9)} / 9
              </h2>
              {step < 7 ? (
                <label className="form-label mt-5">
                  {d(current)}
                  {step === 2 ? (
                    <select
                      className="form-input"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    >
                      <option value="">—</option>
                      {categoriesDemo.map((c) => (
                        <option value={c} key={c}>
                          {categoryLabel(c, locale)}
                        </option>
                      ))}
                    </select>
                  ) : step === 3 ? (
                    <select
                      className="form-input"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    >
                      <option value="">—</option>
                      {["Tanuku", "Velpur", "Undrajavaram"].map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="form-input"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      placeholder={
                        step === 4
                          ? "08:00–20:00"
                          : step === 5
                            ? "149 / 450 / 200"
                            : step === 6
                              ? "PREVIEW Technician A"
                              : ""
                      }
                      maxLength={100}
                    />
                  )}
                </label>
              ) : (
                <>
                  <Notice>{d("verification")}</Notice>
                  <dl className="demo-details">
                    {Object.entries(demo.state.onboarding)
                      .filter(([k]) => k.startsWith(prefix))
                      .map(([raw, v]) => {
                        const k = raw.slice(prefix.length);
                        return (
                          <div key={k}>
                            <dt>{keys.includes(k as DemoKey) ? d(k as DemoKey) : "PREVIEW"}</dt>
                            <dd>{v}</dd>
                          </div>
                        );
                      })}
                  </dl>
                </>
              )}
              {step === 5 && (
                <PriceBreakdown price={calculate(demo.state.policy.electrician)} merchant />
              )}
              {error && <Notice error>{error}</Notice>}
              {done ? (
                <Notice>{d("submitted")}</Notice>
              ) : (
                <div className="demo-action-row">
                  <Button asChild variant="outline">
                    <Link to={routes[Math.max(0, step - 1)] ?? "/merchant/onboarding/business"}>
                      {locale === "te-IN" ? "వెనుకకు" : "Back"}
                    </Link>
                  </Button>
                  <Button type="submit" disabled={demo.busy}>
                    {d(step >= 8 ? "verification" : "continue")}
                  </Button>
                </div>
              )}
            </form>
            <aside className="summary-panel" aria-label={d("verification")}>
              <h2>{d("verification")}</h2>
              <Notice>{d("registrationNotice")}</Notice>
              <p>
                {demo.state.onboarding[prefix + "submitted"] === "yes"
                  ? d("submitted")
                  : d("pending")}
              </p>
            </aside>
          </div>
        </RoleGate>
      </DemoWorkspace>
    </PageShell>
  );
}

/* Demo routes exist only in explicit local demo mode. */
