import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { useFixHub24 } from "./context";
import { apiRequest, ApiError } from "./api-client";
import { PageShell, PageTop, Notice } from "./shared";

export function RealAuth({ mode = "sign-in" }: { mode?: string }) {
  const { locale, t } = useFixHub24();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  // SSR markup is visible before hydration attaches onSubmit; keep every
  // control disabled until mounted so an early fill/Enter/click cannot
  // trigger a native GET submission that leaks/loses the email or code
  // (the OTP journey flake). Enabled = React handlers are live.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const te = locale === "te-IN";
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const focusField = () => (stage === "code" ? codeRef : emailRef).current?.focus();
  const registering = mode.includes("register");

  async function requestEmailCode(emailAddress: string = email) {
    const result = await apiRequest<{ message: string }>("/api/v1/auth/code", {
      method: "POST",
      body: JSON.stringify({ email: emailAddress, locale: te ? "te-IN" : "en-IN" }),
    });
    setMessage(result.message);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    // Read the DOM values too: a fast user (or autofill) can fill the form
    // before hydration attaches onChange, leaving React state empty.
    const formData = new FormData(event.currentTarget);
    const submittedEmail = String(formData.get("email") ?? email).trim() || email;
    const submittedCode = String(formData.get("code") ?? code).replace(/\D/g, "") || code;
    if (submittedEmail !== email) setEmail(submittedEmail);
    if (submittedCode !== code) setCode(submittedCode);
    // Client-side checks first: the form is noValidate, so without these an
    // empty/invalid submit only surfaced a raw English API error.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submittedEmail)) {
      setError(t("invalidEmail"));
      setBusy(false);
      emailRef.current?.focus();
      return;
    }
    if (stage === "code" && submittedCode.length !== 6) {
      setError(t("invalidCode"));
      setBusy(false);
      codeRef.current?.focus();
      return;
    }
    try {
      if (stage === "email") {
        await requestEmailCode(submittedEmail);
        setStage("code");
      } else {
        const session = await apiRequest<{ roles?: string[] }>("/api/v1/auth/verify", {
          method: "POST",
          body: JSON.stringify({ email: submittedEmail, code: submittedCode }),
        });
        if (session.roles?.includes("admin")) await navigate({ to: "/admin" });
        else if (session.roles?.includes("merchant")) await navigate({ to: "/merchant/requests" });
        else if (session.roles?.includes("technician")) await navigate({ to: "/technician/jobs" });
        else await navigate({ to: "/customer/bookings" });
      }
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : te
            ? "అభ్యర్థన పూర్తి కాలేదు. మళ్లీ ప్రయత్నించండి."
            : "We could not complete that request. Please try again.",
      );
      // Busy state disabled the focused control; restore focus to the
      // field once it re-enables (next frame, after setBusy(false)).
      requestAnimationFrame(focusField);
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (busy || stage !== "code") return;
    setBusy(true);
    setResending(true);
    setError("");
    setMessage("");
    try {
      await requestEmailCode();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : te
            ? "కోడ్‌ను మళ్లీ పంపలేకపోయాం. కొద్దిసేపటి తర్వాత ప్రయత్నించండి."
            : "We could not resend the code. Please try again shortly.",
      );
    } finally {
      setResending(false);
      setBusy(false);
    }
  }

  return (
    <PageShell functionalPreview authState="signed-out">
      <main id="main" className="wrap">
        <section className="auth-panel mx-auto max-w-lg">
          <PageTop
            title={
              stage === "code"
                ? te
                  ? "మీ ఇమెయిల్ చూడండి"
                  : "Check your email"
                : registering
                  ? te
                    ? "FixHub24లో చేరండి"
                    : "Create your FixHub24 account"
                  : te
                    ? "FixHub24కు సైన్ ఇన్ చేయండి"
                    : "Sign in to FixHub24"
            }
            desc={
              stage === "code"
                ? te
                  ? "మీకు పంపిన ఆరు అంకెల కోడ్‌ను నమోదు చేయండి. ఇది పది నిమిషాల తరువాత గడువు ముగుస్తుంది."
                  : "Enter the six-digit code we sent you. It expires after ten minutes."
                : te
                  ? "మీ ఇమెయిల్‌తో కొనసాగండి. పాస్‌వర్డ్ అవసరం లేదు."
                  : "Use your email to continue. No password is required."
            }
          />
          <form onSubmit={submit} noValidate data-hydrated={ready || undefined}>
            {stage === "email" ? (
              <div className="form-group">
                <label htmlFor="fixhub24-email" className="form-label">
                  {te ? "ఇమెయిల్ చిరునామా" : "Email address"}
                </label>
                <input
                  ref={emailRef}
                  id="fixhub24-email"
                  name="email"
                  className="form-input"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  inputMode="email"
                  maxLength={254}
                  required
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "fixhub24-auth-error" : undefined}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={busy || !ready}
                />
              </div>
            ) : (
              <div className="fixhub24-auth-step">
                <p className="mb-4 text-sm">{email}</p>
                <div className="form-group">
                  <label htmlFor="fixhub24-code" className="form-label">
                    {te ? "ఆరు అంకెల కోడ్" : "Six-digit code"}
                  </label>
                  <input
                    ref={codeRef}
                    id="fixhub24-code"
                    name="code"
                    className="form-input"
                    autoFocus
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? "fixhub24-auth-error" : undefined}
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    disabled={busy || !ready}
                  />
                </div>
              </div>
            )}
            {message && (
              <div role="status" className="mb-4">
                <Notice>{message}</Notice>
              </div>
            )}
            {error && (
              <div id="fixhub24-auth-error" className="mb-4">
                <Notice error>{error}</Notice>
              </div>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={!ready || busy || (stage === "code" && code.length !== 6)}
            >
              {busy
                ? te
                  ? "దయచేసి వేచి ఉండండి…"
                  : "Please wait…"
                : stage === "email"
                  ? te
                    ? "కోడ్ పంపండి"
                    : "Send sign-in code"
                  : te
                    ? "ధృవీకరించి కొనసాగండి"
                    : "Verify and continue"}
            </Button>
            {stage === "code" && (
              <div className="mt-2 grid gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void resendCode()}
                >
                  {resending
                    ? te
                      ? "పంపిస్తోంది…"
                      : "Sending…"
                    : te
                      ? "కోడ్‌ను మళ్లీ పంపండి"
                      : "Resend code"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  disabled={busy}
                  onClick={() => {
                    setStage("email");
                    setCode("");
                    setMessage("");
                  }}
                >
                  {te ? "ఇమెయిల్ మార్చండి" : "Use a different email"}
                </Button>
              </div>
            )}
          </form>
          <p className="legal-links mt-5 text-xs text-muted-foreground">
            {te ? "కొనసాగడానికి ముందు " : "Before continuing, review the "}
            <Link className="underline" to="/terms">
              {te ? "నిబంధనలు" : "Terms"}
            </Link>
            {te ? " మరియు " : " and "}
            <Link className="underline" to="/privacy">
              {te ? "గోప్యతా విధానం" : "Privacy information"}
            </Link>
            .
          </p>
        </section>
      </main>
    </PageShell>
  );
}
