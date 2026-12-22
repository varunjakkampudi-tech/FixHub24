import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { useFixHub24 } from "./context";

function subscribeOnlineStatus(listener: () => void): () => void {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

function onlineSnapshot(): boolean {
  return navigator.onLine;
}

// Server render assumes online so first paint matches a connected client;
// the real state takes over on hydration via the online/offline events.
function onlineServerSnapshot(): boolean {
  return true;
}

/**
 * Fixed banner while the device is offline, plus a short "back online"
 * confirmation when the connection returns. It never blocks the page: the
 * content underneath stays readable, actions simply fail until reconnect.
 * Sits above the cookie banner / mobile bottom nav via CSS offsets.
 */
export function OfflineBanner() {
  const { t, locale } = useFixHub24();
  const online = useSyncExternalStore(subscribeOnlineStatus, onlineSnapshot, onlineServerSnapshot);
  const [showBackOnline, setShowBackOnline] = useState(false);
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) {
      // Offline banner takes render priority, so a stale back-online
      // flag is never visible; its timer is cleared by the cleanup below.
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setShowBackOnline(true);
    const timer = window.setTimeout(() => setShowBackOnline(false), 3500);
    return () => window.clearTimeout(timer);
  }, [online]);

  if (!online) {
    return (
      <div className="offline-banner" role="status" aria-live="polite">
        <WifiOff aria-hidden="true" />
        <p>
          <strong>{t("offline")}</strong>
          <span>{t("offlineDesc")}</span>
        </p>
      </div>
    );
  }

  if (showBackOnline) {
    const te = locale === "te-IN";
    return (
      <div className="offline-banner is-back-online" role="status" aria-live="polite">
        <Wifi aria-hidden="true" />
        <p>
          <strong>{te ? "మళ్లీ ఆన్‌లైన్‌లో ఉన్నారు" : "Back online"}</strong>
          <span>{te ? "కనెక్షన్ తిరిగి వచ్చింది." : "Your connection is back."}</span>
        </p>
      </div>
    );
  }

  return null;
}
