import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey } from "../demo-copy";
import { rolePath } from "../demo-controls";

export function DemoAuth({ mode = "sign-in" }: { mode?: string }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const navigate = useNavigate();
  const d = (k: DemoKey) => dt(k, locale);
  const [selected, setSelected] = useState("sample-c1");
  const [alias, setAlias] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState(0);
  const [error, setError] = useState("");
  const denied = mode.includes("denied") || mode.includes("suspended") || mode.includes("pending");
  const expired = mode.includes("expired");
  const logoutRef = useRef(demo.logout);
  useEffect(() => {
    logoutRef.current = demo.logout;
  });
  useEffect(() => {
    if (expired) logoutRef.current();
  }, [expired]);
  const otp = mode.includes("otp") || mode.includes("verification") || stage === 1;
  const recovery = mode.includes("password");
  const register = mode.includes("register") || mode.includes("sign-up");
  return (
    <PageShell>
      <main id="main" className="wrap">
        <div className="auth-panel mx-auto max-w-lg">
          <PageTop
            title={d(
              denied
                ? "denied"
                : expired
                  ? "sessionExpired"
                  : recovery
                    ? mode.includes("reset")
                      ? "resetPassword"
                      : "forgot"
                    : register
                      ? "register"
                      : "signin",
            )}
            desc={d("registrationNotice")}
          />
          {demo.persona && (
            <Notice>
              {demo.persona.name} · {d(demo.persona.role)}
            </Notice>
          )}
          {denied ? (
            <Notice warning>{d("permission")}</Notice>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setError("");
                if (otp) {
                  if (code !== "000000") {
                    setError(d("required"));
                    return;
                  }
                  demo.login(selected);
                  const p = demo.state.personas.find((p) => p.id === selected);
                  if (p) navigate({ to: rolePath(p.role) });
                } else if (recovery) {
                  if (!alias.trim()) {
                    setError(d("required"));
                    return;
                  }
                  setStage(2);
                } else if (register) {
                  if (!alias.trim()) {
                    setError(d("required"));
                    return;
                  }
                  setStage(1);
                } else {
                  demo.login(selected);
                  const p = demo.state.personas.find((p) => p.id === selected);
                  if (p) navigate({ to: rolePath(p.role) });
                }
              }}
            >
              {!recovery && (
                <div className="form-group">
                  <label htmlFor="auth-persona" className="form-label font-medium">
                    {locale === "te-IN" ? "లాగిన్ పాత్రను ఎంచుకోండి" : "Select Sign-In Role"}
                  </label>
                  <p className="text-xs text-muted-foreground mb-2">
                    {locale === "te-IN"
                      ? "4 ప్రివ్యూ పాత్రలు: కస్టమర్, వ్యాపారి, సాంకేతిక నిపుణుడు, అడ్మిన్."
                      : "Four PREVIEW roles: Customer, Merchant, Technician and Admin."}
                  </p>
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    {[
                      {
                        id: "sample-c1",
                        label: locale === "te-IN" ? "కస్టమర్" : "Customer",
                        desc: "User",
                      },
                      {
                        id: "sample-m1",
                        label: locale === "te-IN" ? "వ్యాపారి" : "Merchant",
                        desc: "Provider",
                      },
                      {
                        id: "sample-t1",
                        label: locale === "te-IN" ? "సాంకేతిక నిపుణుడు" : "Technician",
                        desc: "Jobs",
                      },
                      {
                        id: "sample-admin",
                        label: locale === "te-IN" ? "అడ్మిన్ (నేను)" : "Admin (Me)",
                        desc: "Console",
                      },
                    ].map((roleChoice) => (
                      <button
                        key={roleChoice.id}
                        type="button"
                        aria-pressed={selected === roleChoice.id}
                        onClick={() => setSelected(roleChoice.id)}
                        className={`flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all ${
                          selected === roleChoice.id
                            ? "border-foreground bg-orange-soft text-orange-ink font-bold shadow-none"
                            : "border-border hover:bg-muted/50 text-foreground"
                        }`}
                      >
                        <span className="text-sm">{roleChoice.label}</span>
                        <span className="text-[10px] text-muted-foreground uppercase">
                          {roleChoice.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                  <select
                    id="auth-persona"
                    className="form-input text-xs"
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    <option value="sample-c1">
                      Customer · {locale === "te-IN" ? "కస్టమర్" : "Customer"}
                    </option>
                    <option value="sample-m1">
                      Merchant · {locale === "te-IN" ? "వ్యాపారి" : "Merchant"}
                    </option>
                    <option value="sample-t1">
                      Technician · {locale === "te-IN" ? "సాంకేతిక నిపుణుడు" : "Technician"}
                    </option>
                    <option value="sample-admin">
                      Admin (Me) · {locale === "te-IN" ? "అడ్మిన్" : "Super Admin"}
                    </option>
                  </select>
                </div>
              )}
              {(register || recovery) && !otp && (
                <div className="form-group">
                  <label htmlFor="fictional-alias" className="form-label">
                    {d("displayName")}
                  </label>
                  <input
                    id="fictional-alias"
                    className="form-input"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                    autoComplete="off"
                    maxLength={60}
                  />
                </div>
              )}
              {recovery && <Notice>{d("recoveryNotice")}</Notice>}
              {otp && (
                <div className="form-group">
                  <Button asChild variant="outline">
                    <Link to="/communications/verify">
                      {locale === "te-IN"
                        ? "వివరణాత్మక ప్రివ్యూ ఫోన్ ధృవీకరణ"
                        : "Detailed PREVIEW phone verification"}
                    </Link>
                  </Button>
                  <label htmlFor="mock-otp" className="form-label">
                    {d("otp")}
                  </label>
                  <input
                    id="mock-otp"
                    className="form-input"
                    inputMode="numeric"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    maxLength={6}
                  />
                </div>
              )}
              {error && <Notice error>{error}</Notice>}
              {stage === 2 ? (
                <Notice>
                  {d("recoveryNotice")} · {d("ok")}
                </Notice>
              ) : (
                <Button type="submit" className="w-full">
                  {d(otp ? "verify" : "continue")}
                </Button>
              )}
              <div className="demo-action-row">
                <Button asChild variant="ghost">
                  <Link to="/register">{d("register")}</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link to="/forgot-password">{d("forgot")}</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link to="/reset-password">{d("resetPassword")}</Link>
                </Button>
              </div>
            </form>
          )}
          <Button asChild variant="outline">
            <Link to="/demo">{d("switcher")}</Link>
          </Button>
          {demo.persona && (
            <Button
              variant="ghost"
              onClick={() => {
                demo.logout();
                navigate({ to: "/sign-in" });
              }}
            >
              {d("signout")}
            </Button>
          )}
        </div>
      </main>
    </PageShell>
  );
}
