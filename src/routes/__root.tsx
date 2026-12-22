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
import manropeLatinUrl from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url";
import { FixHub24Provider, useFixHub24 } from "../features/fixhub24/context";
import { DEMO_MODE_ENABLED } from "../features/fixhub24/demo-mode";
import { CookieConsentBanner } from "../features/fixhub24/cookie-consent";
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
    <main id="main" className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="error-panel w-full max-w-md">
        <p className="error-code">404 · FixHub24</p>
        <h1 className="mt-2 text-4xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("pageNotFoundTitle")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("pageNotFoundDesc")}</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center min-h-11 rounded border border-foreground bg-cta px-4 py-2 text-sm font-bold text-cta-foreground transition-colors hover:bg-foreground hover:text-background"
          >
            {t("goHome")}
          </Link>
        </div>
      </div>
    </main>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const { t } = useFixHub24();

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="error-panel w-full max-w-md">
        <p className="error-code">500 · FixHub24</p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">
          {t("pageLoadErrorTitle")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("pageLoadErrorDesc")}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center min-h-11 rounded border border-foreground bg-cta px-4 py-2 text-sm font-bold text-cta-foreground transition-colors hover:bg-foreground hover:text-background"
          >
            {t("retry")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center min-h-11 rounded border border-foreground bg-card px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted"
          >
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
      { name: "theme-color", content: "#1a1d21" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "FixHub24" },
      { title: "FixHub24 · తణుకులో స్థానిక సేవలు · Local services in Tanuku" },
      {
        name: "description",
        content:
          "తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలను ప్రారంభించడానికి Viswatra యొక్క FixHub24 సిద్ధమవుతోంది. ధృవీకరించిన నిపుణులు చేరిన తర్వాత బుకింగ్‌లు తెరుస్తాయి. FixHub24 by Viswatra is preparing to launch English and Telugu local household services in Tanuku. Bookings open after verified providers are onboarded.",
      },
      { name: "author", content: "Viswatra" },
      { property: "og:title", content: "FixHub24 · తణుకులో స్థానిక సేవలు · Local services in Tanuku" },
      {
        property: "og:description",
        content:
          "తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలు. English and Telugu local household services in Tanuku, preparing to launch with verified providers.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "FixHub24" },
      { property: "og:locale", content: "te_IN" },
      { property: "og:locale:alternate", content: "en_IN" },
      { property: "og:image", content: `${import.meta.env.BASE_URL}icon-512.png` },
      { property: "og:image:alt", content: "FixHub24 · Local services in Tanuku" },
      { property: "og:image:width", content: "512" },
      { property: "og:image:height", content: "512" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "FixHub24 · తణుకులో స్థానిక సేవలు · Local services in Tanuku" },
      {
        name: "twitter:description",
        content:
          "తణుకులో తెలుగు, ఇంగ్లీష్ స్థానిక గృహ సేవలు. English and Telugu local household services in Tanuku, preparing to launch with verified providers.",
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
        href: manropeLatinUrl,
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
    <html lang="te">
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
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>("#main h1");
      const main = document.querySelector<HTMLElement>("#main");
      const target = heading ?? main;
      if (target) {
        if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
      }
      setAnnouncement(document.title);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
