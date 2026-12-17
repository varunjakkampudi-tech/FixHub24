import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useFixHub24 } from "./context";

export const COOKIE_CONSENT_KEY = "fixhub24-cookie-consent-v1";

export type CookieConsent = {
  essential: true;
  analytics: boolean;
  savedAt: string;
};

export function readCookieConsent(
  storage: Pick<Storage, "getItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): CookieConsent | null {
  try {
    const raw = storage?.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsent>;
    if (parsed.essential !== true || typeof parsed.analytics !== "boolean") return null;
    return {
      essential: true,
      analytics: parsed.analytics,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    };
  } catch {
    return null;
  }
}

export function saveCookieConsent(analytics: boolean): CookieConsent {
  const consent: CookieConsent = {
    essential: true,
    analytics,
    savedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent));
  } catch {
    // Storage may be unavailable (private mode); the choice simply will not persist.
  }
  return consent;
}

/** Banner shown until the visitor makes a choice; the choice persists locally. */
export function CookieConsentBanner() {
  const { t } = useFixHub24();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(readCookieConsent() === null);
  }, []);
  if (!visible) return null;
  const choose = (analytics: boolean) => {
    saveCookieConsent(analytics);
    setVisible(false);
  };
  return (
    <section
      aria-label={t("cookieBannerTitle")}
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-background p-4 shadow-lg"
    >
      <div className="wrap flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold">{t("cookieBannerTitle")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("cookieBannerDesc")}{" "}
            <Link to="/cookies" className="text-link">
              {t("cookies")}
            </Link>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" onClick={() => choose(false)}>
            {t("cookieEssentialOnly")}
          </Button>
          <Button onClick={() => choose(true)}>{t("cookieAccept")}</Button>
        </div>
      </div>
    </section>
  );
}
