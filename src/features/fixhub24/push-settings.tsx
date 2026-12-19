import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, apiRequest } from "./api-client";
import { useFixHub24 } from "./context";

/**
 * Push notification settings for this device (Web Push).
 *
 * Copy is inline EN/TE by design: this panel is self-contained and does not
 * add keys to locales.ts. Mount it in a signed-in account surface; the API
 * routes it calls are:
 *   GET    /api/v1/push/status
 *   POST   /api/v1/push/subscriptions   (PushSubscription.toJSON() body)
 *   DELETE /api/v1/push/subscriptions   ({ endpoint })
 * It also needs the service worker to handle `push`/`notificationclick`
 * events, and registration via registerServiceWorker() (pwa.ts) — without
 * an active worker this panel reports "not ready" instead of failing.
 */

const copy = {
  en: {
    title: "Push notifications",
    description:
      "Get booking updates on this device, even when FixHub24 is closed. You can turn this off any time.",
    turnOn: "Turn on",
    turnOff: "Turn off",
    on: "Push notifications are on for this device.",
    off: "Push notifications are off for this device.",
    unsupported: "This browser does not support push notifications.",
    notReady: "Push notifications are not ready on this device yet. Reload the page and try again.",
    unavailable: "Push notifications are not available yet.",
    denied:
      "Notifications are blocked for this site. Allow them in your browser settings, then try again.",
    signIn: "Sign in to turn on push notifications.",
    loading: "Checking push notifications…",
    working: "Please wait…",
    error: "Something went wrong. Please try again.",
    retry: "Try again",
  },
  te: {
    title: "పుష్ నోటిఫికేషన్‌లు",
    description: "FixHub24 మూసివేసినప్పుడు కూడా, ఈ పరికరంలో బుకింగ్ అప్‌డేట్‌లు పొందండి. ఎప్పుడైనా ఆఫ్ చేయవచ్చు.",
    turnOn: "ఆన్ చేయండి",
    turnOff: "ఆఫ్ చేయండి",
    on: "ఈ పరికరంలో పుష్ నోటిఫికేషన్‌లు ఆన్‌లో ఉన్నాయి.",
    off: "ఈ పరికరంలో పుష్ నోటిఫికేషన్‌లు ఆఫ్‌లో ఉన్నాయి.",
    unsupported: "ఈ బ్రౌజర్ పుష్ నోటిఫికేషన్‌లకు మద్దతు ఇవ్వదు.",
    notReady: "ఈ పరికరంలో పుష్ నోటిఫికేషన్‌లు ఇంకా సిద్ధంగా లేవు. పేజీని రీలోడ్ చేసి మళ్లీ ప్రయత్నించండి.",
    unavailable: "పుష్ నోటిఫికేషన్‌లు ఇంకా అందుబాటులో లేవు.",
    denied: "ఈ సైట్‌కు నోటిఫికేషన్‌లు బ్లాక్ చేయబడ్డాయి. బ్రౌజర్ సెట్టింగ్‌లలో అనుమతించి, మళ్లీ ప్రయత్నించండి.",
    signIn: "పుష్ నోటిఫికేషన్‌లను ఆన్ చేయడానికి సైన్ ఇన్ చేయండి.",
    loading: "పుష్ నోటిఫికేషన్‌లను తనిఖీ చేస్తున్నాము…",
    working: "దయచేసి వేచి ఉండండి…",
    error: "ఏదో తప్పు జరిగింది. దయచేసి మళ్లీ ప్రయత్నించండి.",
    retry: "మళ్లీ ప్రయత్నించండి",
  },
} as const;

type Phase = "loading" | "not-ready" | "unavailable" | "ready" | "error";

/** Decode a base64url VAPID public key into the bytes PushManager expects. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index);
  return output;
}

function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function activeRegistration(): Promise<ServiceWorkerRegistration | null> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing?.active) return existing;
  // Registration happens on window load (pwa.ts); wait briefly for it, but
  // never hang forever when no worker is registered (e.g. dev builds).
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5_000)),
  ]);
}

export function PushSettingsPanel() {
  const { locale } = useFixHub24();
  const text = locale === "te-IN" ? copy.te : copy.en;
  const [phase, setPhase] = useState<Phase>("loading");
  const [subscribed, setSubscribed] = useState(false);
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  // False on the server/first paint, true after hydration; support is a
  // browser capability, read during render rather than synced via effect.
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const supported = hydrated && pushSupported();
  const permission = permissionOverride ?? (supported ? Notification.permission : null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const publicKeyRef = useRef<string | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  // Resolves to an outcome instead of setting state directly, so the
  // effect applies it in a .then callback (same pattern as useLoad).
  const load = useCallback(async (): Promise<{ phase: Phase; subscribed: boolean }> => {
    let status: { enabled?: unknown; publicKey?: unknown };
    try {
      status = await apiRequest<{ enabled?: unknown; publicKey?: unknown }>("/api/v1/push/status");
    } catch (cause) {
      // 503 PUSH_DISABLED is the honest "not configured yet" answer.
      publicKeyRef.current = null;
      return {
        phase:
          cause instanceof ApiError && cause.code === "PUSH_DISABLED" ? "unavailable" : "error",
        subscribed: false,
      };
    }
    if (status.enabled !== true || typeof status.publicKey !== "string" || !status.publicKey) {
      publicKeyRef.current = null;
      return { phase: "unavailable", subscribed: false };
    }
    publicKeyRef.current = status.publicKey;
    const registration = await activeRegistration();
    if (!registration) return { phase: "not-ready", subscribed: false };
    registrationRef.current = registration;
    const existing = await registration.pushManager.getSubscription();
    return { phase: "ready", subscribed: existing !== null };
  }, []);

  useEffect(() => {
    if (!supported) return;
    let active = true;
    load().then((outcome) => {
      if (!active) return;
      setSubscribed(outcome.subscribed);
      setPhase(outcome.phase);
    });
    return () => {
      active = false;
    };
  }, [load, supported]);

  function retry() {
    setPhase("loading");
    setError("");
    load().then((outcome) => {
      setSubscribed(outcome.subscribed);
      setPhase(outcome.phase);
    });
  }

  async function turnOn() {
    const registration = registrationRef.current;
    const publicKey = publicKeyRef.current;
    if (!registration || !publicKey || busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      // Permission must be requested from this user gesture.
      const result = await Notification.requestPermission();
      setPermissionOverride(result);
      if (result !== "granted") {
        setError(text.denied);
        return;
      }
      const applicationServerKey = urlBase64ToUint8Array(publicKey);
      let subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        // A subscription created under a different VAPID key cannot be
        // reused; drop it (server copy too) and subscribe afresh.
        const currentKey = subscription.options.applicationServerKey;
        const sameKey =
          currentKey !== null &&
          currentKey.byteLength === applicationServerKey.byteLength &&
          new Uint8Array(currentKey).every((byte, index) => byte === applicationServerKey[index]);
        if (!sameKey) {
          await apiRequest("/api/v1/push/subscriptions", {
            method: "DELETE",
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          }).catch(() => undefined);
          await subscription.unsubscribe();
          subscription = null;
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }
      try {
        await apiRequest("/api/v1/push/subscriptions", {
          method: "POST",
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch (cause) {
        // Do not leave a browser subscription the server never recorded.
        await subscription.unsubscribe().catch(() => undefined);
        throw cause;
      }
      setSubscribed(true);
      setMessage(text.on);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 401 ? text.signIn : text.error);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    const registration = registrationRef.current;
    if (!registration || busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        // Server first: if that fails, the local subscription stays so the
        // person can retry instead of silently still receiving pushes.
        await apiRequest("/api/v1/push/subscriptions", {
          method: "DELETE",
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setMessage(text.off);
    } catch {
      setError(text.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="summary-panel space-y-3" aria-labelledby="push-settings-title">
      <h2 id="push-settings-title" className="text-lg font-semibold">
        {text.title}
      </h2>
      <p>{text.description}</p>
      {hydrated && !supported ? (
        <p>{text.unsupported}</p>
      ) : phase === "loading" ? (
        <p aria-live="polite">{text.loading}</p>
      ) : phase === "unavailable" ? (
        <p>{text.unavailable}</p>
      ) : phase === "not-ready" ? (
        <>
          <p>{text.notReady}</p>
          <Button type="button" variant="outline" onClick={retry}>
            {text.retry}
          </Button>
        </>
      ) : phase === "error" ? (
        <>
          <p role="alert">{text.error}</p>
          <Button type="button" variant="outline" onClick={retry}>
            {text.retry}
          </Button>
        </>
      ) : (
        <>
          <p aria-live="polite">{subscribed ? text.on : text.off}</p>
          {permission === "denied" && !subscribed ? <p role="alert">{text.denied}</p> : null}
          {subscribed ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void turnOff()}>
              {busy ? text.working : text.turnOff}
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={() => void turnOn()}>
              {busy ? text.working : text.turnOn}
            </Button>
          )}
        </>
      )}
      {message ? <p aria-live="polite">{message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
