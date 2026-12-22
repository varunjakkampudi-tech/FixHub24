import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import appCss from "../styles.css?url";
import interLatinUrl from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import { FixHub24Provider, useFixHub24 } from "../features/fixhub24/context";
import { DEMO_MODE_ENABLED } from "../features/fixhub24/demo-mode";
import { CookieConsentBanner } from "../features/fixhub24/cookie-consent";
import { OfflineBanner } from "../features/fixhub24/offline-banner";
import { NavigationProgress } from "@/components/ui/route-pending";
import { Compass, TriangleAlert } from "lucide-react";
import { registerServiceWorker } from "../features/fixhub24/pwa";
import { jsonLdScript, localBusinessSchema, organizationSchema } from "../features/fixhub24/seo";
import { Suspense, lazy, useEffect, useRef, useState } from "react";

// Toasts are never needed for first paint; load sonner after hydration so it
// stays out of the entry bundle every public page downloads.
const Toaster = lazy(() => import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })));
// Demo provider is local-demo only; a static import would put the whole demo
// graph (models, zod, sonner) into the root route's preload list.
const DemoProvider = lazy(() =>
  import("../features/fixhub24/demo-provider").then((m) => ({ default: m.DemoProvider })),
);

function NotFoundComponent() {
  const { t } = useFixHub24();
  return (
    <main id="main" className="error-page">
      <div className="error-panel">
        <span className="error-icon" aria-hidden="true">
          <Compass />
        </span>
        <p className="error-code">404 · FixHub24</p>
        <h1>{t("pageNotFoundTitle")}</h1>
        <p className="error-desc">{t("pageNotFoundDesc")}</p>
        <div className="error-actions">
          <Link to="/" className="error-button error-button-primary">
            {t("goHome")}
          </Link>
          <Link to="/services" className="error-button error-button-secondary">
            {t("allServices")}
          </Link>
        </div>
      </div>
    </main>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const { t } = useFixHub24();

  // Log once per error, not on every render of the error screen.
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="error-page">
      <div className="error-panel" role="alert">
        <span className="error-icon" aria-hidden="true">
          <TriangleAlert />
        </span>
        <p className="error-code">500 · FixHub24</p>
        <h1>{t("pageLoadErrorTitle")}</h1>
        <p className="error-desc">{t("pageLoadErrorDesc")}</p>
        <div className="error-actions">
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="error-button error-button-primary"
          >
            {t("retry")}
          </button>
          <a href="/" className="error-button error-button-secondary">
            {t("goHome")}
          </a>
        </div>
      </div>
    </main>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#1b1e23" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "FixHub24" },
      { title: "FixHub24 · Local services in Tanuku · తణుకులో స్థానిక సేవలు" },
      {
        name: "description",
        content:
          "FixHub24 by Viswatra is preparing to launch English and Telugu local household services in Tanuku. Bookings open after verified providers are onboarded. తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలను ప్రారంభించడానికి Viswatra యొక్క FixHub24 సిద్ధమవుతోంది. ధృవీకరించిన నిపుణులు చేరిన తర్వాత బుకింగ్‌లు తెరుస్తాయి.",
      },
      { name: "author", content: "Viswatra" },
      { property: "og:title", content: "FixHub24 · Local services in Tanuku · తణుకులో స్థానిక సేవలు" },
      {
        property: "og:description",
        content:
          "English and Telugu local household services in Tanuku, preparing to launch with verified providers. తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలు.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "FixHub24" },
      { property: "og:locale", content: "en_IN" },
      { property: "og:locale:alternate", content: "te_IN" },
      { property: "og:image", content: `${import.meta.env.BASE_URL}icon-512.png` },
      { property: "og:image:alt", content: "FixHub24 · Local services in Tanuku" },
      { property: "og:image:width", content: "512" },
      { property: "og:image:height", content: "512" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "FixHub24 · Local services in Tanuku · తణుకులో స్థానిక సేవలు" },
      {
        name: "twitter:description",
        content:
          "English and Telugu local household services in Tanuku, preparing to launch with verified providers. తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలు.",
      },
      { name: "twitter:image", content: `${import.meta.env.BASE_URL}icon-512.png` },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Primary UI font (latin subset): start the download with the HTML
      // instead of after the stylesheet is parsed.
      {
        rel: "preload",
        href: interLatinUrl,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "icon", href: `${import.meta.env.BASE_URL}favicon.svg`, type: "image/svg+xml" },
      { rel: "manifest", href: `${import.meta.env.BASE_URL}manifest.webmanifest` },
      { rel: "apple-touch-icon", href: `${import.meta.env.BASE_URL}icon-192.png` },
    ],
    scripts: [jsonLdScript(organizationSchema()), jsonLdScript(localBusinessSchema())],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    registerServiceWorker();
  }, []);
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <FixHub24Provider>
          {DEMO_MODE_ENABLED ? (
            <Suspense fallback={null}>
              <DemoProvider>
                {children}
                <Suspense fallback={null}>
                  <Toaster />
                </Suspense>
                <CookieConsentBanner />
              </DemoProvider>
            </Suspense>
          ) : (
            <>
              {children}
              <Suspense fallback={null}>
                <Toaster />
              </Suspense>
              <CookieConsentBanner />
            </>
          )}
          <OfflineBanner />
        </FixHub24Provider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [announcement, setAnnouncement] = useState("");
  const firstRender = useRef(true);

  // SPA route changes must move focus and announce the new page, or
  // keyboard/screen-reader users are left on a vanished link with no cue.
  // First load is untouched (browser focus/scroll restoration wins).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // The pathname updates before the new route mounts, so focusing on
    // the next frame would focus (and announce) the OLD page's heading,
    // which then unmounts and drops focus to <body>. Wait until a
    // different heading element mounts; the deadline covers navigations
    // that reuse the same heading element (e.g. a param change).
    const previousHeading = document.querySelector<HTMLElement>("#main h1");
    const deadline = performance.now() + 2000;
    let frame = 0;
    const focusNewHeading = () => {
      const heading = document.querySelector<HTMLElement>("#main h1");
      if ((!heading || heading === previousHeading) && performance.now() < deadline) {
        frame = requestAnimationFrame(focusNewHeading);
        return;
      }
      const main = document.querySelector<HTMLElement>("#main");
      const target = heading ?? main;
      if (target) {
        if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
      }
      // Announce the new page heading, not document.title: the title is
      // the same site-wide string on every route, so it would announce
      // identical text after every navigation.
      setAnnouncement(heading?.textContent?.trim() || document.title);
    };
    frame = requestAnimationFrame(focusNewHeading);
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <NavigationProgress />
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
