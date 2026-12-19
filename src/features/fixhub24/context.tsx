import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { messages, type MessageKey, type Locale } from "./locales";
import { StoreContext, type Draft } from "./store-context";
import { apiRequest, resolveApiSession } from "./api-client";
import { DEMO_MODE_ENABLED } from "./demo-mode";

const LOCALE_STORAGE_KEY = "fixhub24-locale";

/**
 * Locale lives in localStorage (an external store) so guests keep their
 * choice and signed-in customers additionally sync it to their profile.
 * useSyncExternalStore reads it without a setState-in-effect and keeps the
 * server snapshot at en-IN, matching the previous first-render behaviour.
 */
const localeListeners = new Set<() => void>();
let memoryLocale: Locale | null = null;

function storedLocale(): Locale {
  if (memoryLocale) return memoryLocale;
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    // Only English/Telugu are supported; anything else falls back to English.
    if (saved === "te-IN" || saved === "en-IN") return saved;
  } catch {
    // Storage can be unavailable (private mode); fall back to English.
  }
  return "en-IN";
}

function subscribeLocale(listener: () => void): () => void {
  localeListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === LOCALE_STORAGE_KEY) {
      memoryLocale = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    localeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function writeLocale(next: Locale) {
  if (next !== "en-IN" && next !== "te-IN") {
    memoryLocale = next;
    for (const listener of localeListeners) listener();
    return;
  }
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
    memoryLocale = null;
  } catch {
    // Storage unavailable: keep the in-memory choice for this session.
    memoryLocale = next;
  }
  for (const listener of localeListeners) listener();
}

/** The CSRF cookie is only issued with a session, so guests skip API calls. */
function hasSessionCookie(): boolean {
  return document.cookie.split(";").some((part) => {
    const name = part.trim().split("=")[0];
    return name === "fixhub24_csrf" || name === "__Host-fixhub24_csrf";
  });
}

type ProfileLocale = "en-IN" | "te-IN";

/**
 * Best-effort profile sync: any signed-in role can PATCH /api/v1/profile;
 * guests keep the local choice with no request and no error.
 * A failed PATCH never blocks the language toggle.
 */
export async function syncLocaleToProfile(locale: Locale): Promise<boolean> {
  if (DEMO_MODE_ENABLED || (locale !== "en-IN" && locale !== "te-IN")) return false;
  try {
    if (!hasSessionCookie()) return false;
    const session = await resolveApiSession();
    if (session.mode !== "authenticated") return false;
    await apiRequest("/api/v1/profile", {
      method: "PATCH",
      body: JSON.stringify({ locale }),
    });
    return true;
  } catch {
    return false;
  }
}

/** Saved profile locale for a signed-in user, or null for guests. */
export async function loadProfileLocale(): Promise<ProfileLocale | null> {
  if (DEMO_MODE_ENABLED) return null;
  try {
    if (!hasSessionCookie()) return null;
    const session = await resolveApiSession();
    if (session.mode !== "authenticated") return null;
    const result = await apiRequest<{ profile?: { locale?: unknown } }>("/api/v1/profile");
    const locale = result.profile?.locale;
    return locale === "en-IN" || locale === "te-IN" ? locale : null;
  } catch {
    return null;
  }
}

export function FixHub24Provider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, storedLocale, () => "en-IN" as Locale);
  const userChoseLocale = useRef(false);
  const [draft, setDraft] = useState<Draft>({
    service: "electrician",
    problem: "",
    address: "",
    zone: "Tanuku",
    date: "",
    time: "morning",
    photoNames: [],
    consent: false,
  });
  const [submitted, setSubmitted] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  // Adopt the signed-in user's saved profile locale on load, unless the
  // user already toggled language in this session (their choice wins and is
  // PATCHed instead). Guests keep the local choice.
  useEffect(() => {
    let active = true;
    void loadProfileLocale().then((profileLocale) => {
      if (active && profileLocale && !userChoseLocale.current && profileLocale !== storedLocale())
        writeLocale(profileLocale);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === "te-IN" ? "te" : "en";
  }, [locale]);

  // Normalize an unsupported stored value (e.g. hi-IN) back to en-IN.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved !== null && saved !== "en-IN" && saved !== "te-IN")
        localStorage.setItem(LOCALE_STORAGE_KEY, "en-IN");
    } catch {
      // Storage unavailable; the in-memory fallback already applies.
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    userChoseLocale.current = true;
    writeLocale(next);
    void syncLocaleToProfile(next);
  }, []);

  const t = (key: MessageKey) => messages[key][locale === "te-IN" ? 1 : 0];
  return (
    <StoreContext.Provider
      value={{
        locale,
        setLocale,
        t,
        draft,
        updateDraft: (patch) => setDraft((prev) => ({ ...prev, ...patch })),
        submitted,
        setSubmitted,
        cancelled,
        setCancelled,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}
export function useFixHub24() {
  const context = useContext(StoreContext);
  if (!context) throw new Error("FixHub24Provider is required");
  return context;
}
const siteUrl = (import.meta.env.VITE_FIXHUB24_SITE_URL as string | undefined)?.replace(/\/$/, "");

export function meta(title: string, privatePage = false, path?: string) {
  const description = `${title} · FixHub24 by Viswatra is preparing to launch English and Telugu local household services in Tanuku. Bookings open after verified providers are onboarded.`;
  const canonical = siteUrl && path ? `${siteUrl}${path}` : undefined;
  return {
    meta: [
      { title: `${title} | FixHub24` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} | FixHub24` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "FixHub24" },
      {
        property: "og:image",
        content: siteUrl ? `${siteUrl}/icon-512.png` : "/icon-512.png",
      },
      ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:image",
        content: siteUrl ? `${siteUrl}/icon-512.png` : "/icon-512.png",
      },
      ...(privatePage ? [{ name: "robots", content: "noindex,nofollow" }] : []),
    ],
    // Canonical is emitted only once an approved production domain is
    // configured via VITE_FIXHUB24_SITE_URL; the domain is still open.
    ...(canonical ? { links: [{ rel: "canonical", href: canonical }] } : {}),
  };
}
