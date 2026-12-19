/**
 * Registers the minimal offline service worker in production builds only.
 * The worker caches just the static offline page and icons, and falls back
 * to that page for failed navigations; it never caches API or account data.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Offline support is progressive enhancement; failure must not break the app.
    });
  });
}
