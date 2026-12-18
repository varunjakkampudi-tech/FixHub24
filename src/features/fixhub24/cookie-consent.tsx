import { useState, useSyncExternalStore } from "react";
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

const consentListeners = new Set<() => void>();

/** Subscribe to consent changes (this tab's saves and other tabs' writes). */
export function subscribeCookieConsent(listener: () => void): () => void {
  consentListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === COOKIE_CONSENT_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    consentListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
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
  for (const listener of consentListeners) listener();
  return consent;
}

/** Banner shown until the visitor makes a choice; the choice persists locally. */
export function CookieConsentBanner() {
  const { t } = useFixHub24();
  // Hidden on the server/first paint (matching the previous effect-gated
  // banner); shown after mount only while no choice is stored. `dismissed`
  // also hides it for this session if storage cannot persist the choice.
  const needsConsent = useSyncExternalStore(
    subscribeCookieConsent,
    () => readCookieConsent() === null,
    () => false,
  );
  const [dismissed, setDismissed] = useState(false);
  if (!needsConsent || dismissed) return null;
  const choose = (analytics: boolean) => {
    saveCookieConsent(analytics);
    setDismissed(true);
  };
  return (
    <section
      aria-label={t("cookieBannerTitle")}
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg max-[820px]:bottom-16"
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
