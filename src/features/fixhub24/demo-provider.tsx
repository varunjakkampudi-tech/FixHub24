import { communicationsSeed } from "./communications-model";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { DemoContext } from "./demo-context";
import {
  seed,
  transition,
  scenarioSeed,
  type DemoState,
  type Command,
  type Result,
} from "./demo-model";
import { registrySeed } from "./location-model";
import { useFixHub24 } from "./context";
import { dt, eventLabel, type DemoKey } from "./demo-copy";
import { ct, type CommKey } from "./communications-copy";
import { DemoHydration } from "./demo-hydration";
import type { Draft } from "./store-context";

// Layout effect on the client (applies the restored draft/locale before
// paint), plain effect during server rendering where it never runs.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const subscribeNever = () => () => {};
const key = "fixhub24-fictional-demo-v1";
function read(): DemoState | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as DemoState;
    if (!s.registry) {
      s.registry = registrySeed();
      const expanded = seed(1792080000000);
      s.merchants = [
        ...s.merchants,
        ...expanded.merchants.filter((m) => !s.merchants.some((old) => old.id === m.id)),
      ];
      s.personas = [
        ...s.personas,
        ...expanded.personas.filter((p) => !s.personas.some((old) => old.id === p.id)),
      ];
    }
    s.communications ??= communicationsSeed();
    return s.schema === 1 &&
      Array.isArray(s.bookings) &&
      Array.isArray(s.personas) &&
      Array.isArray(s.notifications) &&
      Array.isArray(s.commands) &&
      s.policy &&
      Array.isArray(s.merchants)
      ? s
      : null;
  } catch {
    return null;
  }
}
type DemoBoot = {
  state: DemoState;
  personaId: string;
  lastBookingId: string;
  error: string;
  savedDraft: Partial<Draft> | null;
  preferredLocale: "en-IN" | "te-IN" | null;
};

/**
 * One-time browser-storage snapshot taken in a lazy state initializer, so
 * the first client render already holds the restored demo session instead
 * of an effect copying storage into state after mount. The server snapshot
 * is the fixed seed with no session, matching the hydration placeholder.
 * Storage failures keep the seeded state and surface the same error the
 * previous effect-based startup produced.
 */
function loadBoot(locale: string): DemoBoot {
  let initial = seed(1792080000000);
  if (typeof window === "undefined") {
    return {
      state: initial,
      personaId: "",
      lastBookingId: "",
      error: "",
      savedDraft: null,
      preferredLocale: null,
    };
  }
  try {
    const existing = read();
    initial = existing ?? seed();
    if (!existing) localStorage.setItem(key, JSON.stringify(initial));
    const saved = sessionStorage.getItem("fixhub24-demo-persona") ?? "";
    let savedDraft: Partial<Draft> | null = null;
    if (saved) {
      try {
        const rawDraft = sessionStorage.getItem(`fixhub24-demo-draft-${saved}`);
        if (rawDraft) savedDraft = JSON.parse(rawDraft) as Partial<Draft>;
      } catch {
        /* keep safe defaults */
      }
    }
    const lastBookingId = sessionStorage.getItem("fixhub24-demo-last-booking") ?? "";
    const preferred = saved ? localStorage.getItem(`fixhub24-demo-language-${saved}`) : null;
    return {
      state: initial,
      personaId: saved,
      lastBookingId,
      error: "",
      savedDraft,
      preferredLocale: preferred === "en-IN" || preferred === "te-IN" ? preferred : null,
    };
  } catch {
    return {
      state: initial,
      personaId: "",
      lastBookingId: "",
      error:
        locale === "te-IN"
          ? "బ్రౌజర్ నిల్వ అందుబాటులో లేదు. ఈ ప్రివ్యూలో మార్పులు నిల్వ కాకపోవచ్చు."
          : locale === "hi-IN"
            ? "ब्राउज़र स्टोरेज उपलब्ध नहीं है। इस प्रीव्यू में बदलाव सहेजे नहीं जा सकते।"
            : "Browser storage is unavailable. Changes may not be saved in this preview.",
      savedDraft: null,
      preferredLocale: null,
    };
  }
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const { locale, setLocale, draft, updateDraft } = useFixHub24();
  const [boot] = useState(() => loadBoot(locale));
  const [state, setState] = useState(boot.state);
  const ref = useRef(boot.state);
  // False for the server snapshot, true once mounted on the client; this
  // gates session-dependent children behind the hydration placeholder.
  const ready = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const [personaId, setPersonaId] = useState(boot.personaId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(boot.error);
  const channel = useRef<BroadcastChannel | null>(null);
  const [lastBookingId, setLastBookingId] = useState(boot.lastBookingId);
  const localeRef = useRef(locale);
  const personaRef = useRef(boot.personaId);
  const updateDraftRef = useRef(updateDraft);
  const setLocaleRef = useRef(setLocale);
  // Latest-ref sync after commit (never during render).
  useBeforePaint(() => {
    localeRef.current = locale;
    personaRef.current = personaId;
    updateDraftRef.current = updateDraft;
    setLocaleRef.current = setLocale;
  });
  function apply(s: DemoState) {
    ref.current = s;
    setState(s);
  }
  function publish(s: DemoState) {
    localStorage.setItem(key, JSON.stringify(s));
    apply(s);
    channel.current?.postMessage({ revision: s.revision });
  }
  // Apply the restored draft/locale once (before paint, via the latest
  // refs so an unstable context callback cannot re-run this), then keep
  // this tab in sync with demo writes from other tabs.
  useBeforePaint(() => {
    if (boot.savedDraft) updateDraftRef.current(boot.savedDraft);
    if (boot.preferredLocale) setLocaleRef.current(boot.preferredLocale);
    const sync = () => {
      const next = read();
      if (next) apply(next);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) sync();
    };
    window.addEventListener("storage", onStorage);
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("fixhub24-fictional-demo");
      channel.current.onmessage = sync;
    }
    return () => {
      window.removeEventListener("storage", onStorage);
      channel.current?.close();
    };
  }, [boot]);
  useEffect(() => {
    if (ready && personaId) localStorage.setItem(`fixhub24-demo-language-${personaId}`, locale);
  }, [locale, personaId, ready]);
  const personaIsCustomer = state.personas.find((p) => p.id === personaId)?.role === "customer";
  useEffect(() => {
    if (ready && personaId && personaIsCustomer)
      sessionStorage.setItem(`fixhub24-demo-draft-${personaId}`, JSON.stringify(draft));
  }, [draft, ready, personaId, personaIsCustomer]);
  const previousNotifications = useRef(new Set<string>());
  const notificationPersona = useRef("");
  useEffect(() => {
    const relevant = state.notifications.filter((n) => n.to === personaId);
    const added = relevant.filter((n) => !previousNotifications.current.has(n.id));
    if (notificationPersona.current === personaId && personaId && added.length)
      toast(eventLabel(added[added.length - 1]?.event ?? "created", locale), {
        description: added[added.length - 1]?.bookingId ?? "DEMO",
      });
    previousNotifications.current = new Set(relevant.map((n) => n.id));
    notificationPersona.current = personaId;
  }, [state.notifications, personaId, locale]);
  const inFlight = useRef(false);
  async function locked<T>(task: () => T | Promise<T>) {
    if (navigator.locks) return navigator.locks.request("fixhub24-fictional-demo-write", task);
    return task();
  }
  async function act(command: Omit<Command, "actor" | "id"> & { id?: string }): Promise<Result> {
    if (inFlight.current) return { state: ref.current, ok: false, code: "busy" };
    inFlight.current = true;
    setBusy(true);
    setError("");
    let result: Result;
    try {
      result = await locked(() => {
        const current = read() ?? ref.current;
        const r = transition(current, {
          ...command,
          id: command.id ?? crypto.randomUUID(),
          actor: personaRef.current,
        });
        if (r.ok) publish(r.state);
        else apply(current);
        return r;
      });
      const map: Record<string, DemoKey> = {
        permission: "permission",
        session: "session",
        not_found: "notFound",
        expired: "expired",
        closed: "closed",
        conflict: "conflict",
        capacity: "capacityError",
        status: "status",
        approval: "approval",
        price_changed: "priceChanged",
        invalid_price: "invalidPrice",
        required: "required",
        timeout: "timeoutError",
        offline: "offlineError",
      };
      if (!result.ok) {
        const communicationsErrors: Record<string, CommKey> = {
          consent: "consentRequired",
          policy: "policyBlocked",
          template_required: "templateRequired",
          stale: "stale",
          rate_limited: "rate_limited",
        };
        const commKey =
          command.type === "communications" ? communicationsErrors[result.code] : undefined;
        const message = commKey
          ? ct(commKey, localeRef.current)
          : result.code === "referenced"
            ? localeRef.current === "te-IN"
              ? "ఈ రికార్డు వాడుకలో ఉంది. తొలగించకుండా భద్రపరచండి."
              : "This record is referenced. Archive instead of deleting."
            : dt(map[result.code] ?? "status", localeRef.current);
        setError(message);
        toast.error(message);
      } else {
        toast.success(
          dt(result.code === "duplicate" ? "duplicateResult" : "ok", localeRef.current),
        );
        if (command.type === "create" && result.bookingId) {
          setLastBookingId(result.bookingId);
          sessionStorage.setItem("fixhub24-demo-last-booking", result.bookingId);
        }
      }
    } catch {
      result = { state: ref.current, ok: false, code: "storage" };
      setError(
        localeRef.current === "te-IN"
          ? "బ్రౌజర్ నిల్వ అందుబాటులో లేదు."
          : "Browser storage unavailable. Demo changes were not saved.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
    return result;
  }
  function login(id: string) {
    if (!ref.current.personas.some((p) => p.id === id && !p.deactivated)) return;
    const preferred = localStorage.getItem(`fixhub24-demo-language-${id}`);
    const oldId = personaRef.current;
    if (oldId && ref.current.personas.find((p) => p.id === oldId)?.role === "customer")
      sessionStorage.setItem(`fixhub24-demo-draft-${oldId}`, JSON.stringify(draft));
    if (ref.current.personas.find((p) => p.id === id)?.role === "customer" && oldId !== id) {
      const saved = sessionStorage.getItem(`fixhub24-demo-draft-${id}`);
      try {
        updateDraft(
          saved
            ? JSON.parse(saved)
            : {
                service: "electrician",
                problem: "",
                address: "",
                cityId: "tanuku",
                addressId: "",
                zone: "Tanuku",
                date: "",
                time: "morning",
                photoNames: [],
                consent: false,
              },
        );
      } catch {
        updateDraft({ problem: "", address: "", date: "", consent: false });
      }
    }
    sessionStorage.setItem("fixhub24-demo-persona", id);
    setPersonaId(id);
    personaRef.current = id;
    previousNotifications.current = new Set();
    notificationPersona.current = "";
    setError("");
    if (preferred === "en-IN" || preferred === "te-IN") setLocale(preferred);
  }
  function logout() {
    sessionStorage.removeItem("fixhub24-demo-persona");
    sessionStorage.removeItem("fixhub24-demo-last-booking");
    setPersonaId("");
    personaRef.current = "";
    setLastBookingId("");
    sessionStorage.removeItem(`fixhub24-demo-draft-${personaId}`);
    updateDraft({
      problem: "",
      address: "",
      cityId: "tanuku",
      addressId: "",
      zone: "Tanuku",
      date: "",
      time: "morning",
      photoNames: [],
      consent: false,
    });
    setError("");
  }
  async function reset(scenario = "normal") {
    await locked(() => {
      const next = scenarioSeed(scenario);
      next.revision = (read()?.revision ?? 0) + 1;
      publish(next);
    });
    setLastBookingId("");
    updateDraft({
      problem: "",
      address: "",
      cityId: "tanuku",
      addressId: "",
      zone: "Tanuku",
      date: "",
      time: "morning",
      photoNames: [],
      consent: false,
    });
    for (const p of ref.current.personas) sessionStorage.removeItem(`fixhub24-demo-draft-${p.id}`);
    sessionStorage.removeItem("fixhub24-demo-last-booking");
    setError("");
    toast(dt("reset", localeRef.current));
  }
  return (
    <DemoContext.Provider
      value={{
        state,
        ready,
        persona: state.personas.find((p) => p.id === personaId && !p.deactivated) ?? null,
        busy,
        lastBookingId,
        act,
        login,
        logout,
        reset,
        error,
        clearError: () => setError(""),
      }}
    >
      {ready ? children : <DemoHydration locale={locale} />}
    </DemoContext.Provider>
  );
}
