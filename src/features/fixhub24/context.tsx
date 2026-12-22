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
import { bilingualMetaTitle, metaTitleTe } from "./meta-titles";
import { absoluteUrl, jsonLdScript, siteUrl } from "./seo";

const LOCALE_STORAGE_KEY = "fixhub24-locale";

/**
 * Telugu-first: a first visit with no stored preference starts in Telugu
 * (Tanuku launch audience). Any stored en-IN/te-IN choice — local or, for
 * signed-in users with no local choice, their saved profile locale — is
 * respected and never overridden by this default.
 */
export const DEFAULT_LOCALE: Locale = "te-IN";

/**
 * Locale lives in localStorage (an external store) so guests keep their
 * choice and signed-in customers additionally sync it to their profile.
 * useSyncExternalStore reads it without a setState-in-effect; the server
 * snapshot is the Telugu default so first paint matches a first visit.
 */
const localeListeners = new Set<() => void>();
let memoryLocale: Locale | null = null;

function storedLocale(): Locale {
  if (memoryLocale) return memoryLocale;
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    // Only English/Telugu are supported; a stored choice wins, anything
    // else (including no preference on first visit) uses the default.
    if (saved === "te-IN" || saved === "en-IN") return saved;
  } catch {
    // Storage can be unavailable (private mode); use the default.
  }
  return DEFAULT_LOCALE;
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
  const locale = useSyncExternalStore(subscribeLocale, storedLocale, () => DEFAULT_LOCALE);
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

  // Adopt the signed-in user's saved profile locale on load only when this
  // device has no stored preference of its own, and never after the user
  // toggled language in this session (their choice wins and is PATCHed
  // instead). Guests keep the local choice / Telugu default.
  useEffect(() => {
    let active = true;
    void loadProfileLocale().then((profileLocale) => {
      let hasStoredPreference: boolean;
      try {
        const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
        hasStoredPreference = saved === "en-IN" || saved === "te-IN";
      } catch {
        hasStoredPreference = memoryLocale !== null;
      }
      if (
        active &&
        profileLocale &&
        !userChoseLocale.current &&
        !hasStoredPreference &&
        profileLocale !== storedLocale()
      )
        writeLocale(profileLocale);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === "te-IN" ? "te" : "en";
  }, [locale]);

  // Normalize an unsupported stored value (e.g. hi-IN) to the default.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved !== null && saved !== "en-IN" && saved !== "te-IN")
        localStorage.setItem(LOCALE_STORAGE_KEY, DEFAULT_LOCALE);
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
export function meta(
  title: string,
  privatePage = false,
  path?: string,
  options?: {
    description?: string;
    schema?: (object | undefined)[];
    /** Canonical target when this URL duplicates another page's content. */
    canonicalPath?: string;
  },
) {
  const pageTitle = bilingualMetaTitle(title);
  const description =
    options?.description ??
    `${metaTitleTe(title)} · తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలను ప్రారంభించడానికి Viswatra యొక్క FixHub24 సిద్ధమవుతోంది. ధృవీకరించిన నిపుణులు చేరిన తర్వాత బుకింగ్‌లు తెరుస్తాయి. ${title} · FixHub24 by Viswatra is preparing to launch English and Telugu local household services in Tanuku. Bookings open after verified providers are onboarded.`;
  const canonicalTarget = options?.canonicalPath ?? path;
  const canonical = canonicalTarget ? absoluteUrl(canonicalTarget) : undefined;
  const schemas = (options?.schema ?? []).filter((entry): entry is object => Boolean(entry));
  return {
    meta: [
      { title: pageTitle },
      { name: "description", content: description },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "FixHub24" },
      { property: "og:locale", content: "te_IN" },
      { property: "og:locale:alternate", content: "en_IN" },
      {
        property: "og:image",
        content: siteUrl ? `${siteUrl}/icon-512.png` : "/icon-512.png",
      },
      { property: "og:image:alt", content: "FixHub24 · Local services in Tanuku" },
      { property: "og:image:width", content: "512" },
      { property: "og:image:height", content: "512" },
      ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: pageTitle },
      { name: "twitter:description", content: description },
      {
        name: "twitter:image",
        content: siteUrl ? `${siteUrl}/icon-512.png` : "/icon-512.png",
      },
      ...(privatePage ? [{ name: "robots", content: "noindex,nofollow" }] : []),
    ],
    // Canonical is emitted only once an approved production domain is
    // configured via VITE_FIXHUB24_SITE_URL; the domain is still open.
    ...(canonical ? { links: [{ rel: "canonical", href: canonical }] } : {}),
    ...(schemas.length ? { scripts: schemas.map(jsonLdScript) } : {}),
  };
}
