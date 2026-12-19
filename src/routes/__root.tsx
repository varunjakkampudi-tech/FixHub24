import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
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
import { Suspense, lazy, useEffect } from "react";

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
      { title: "FixHub24 · Local services in Tanuku" },
      {
        name: "description",
        content:
          "FixHub24 by Viswatra is preparing to launch English and Telugu local household services in Tanuku. Bookings open after verified providers are onboarded.",
      },
      { name: "author", content: "Viswatra" },
      { property: "og:title", content: "FixHub24 · Local services in Tanuku" },
      {
        property: "og:description",
        content:
          "English and Telugu local household services in Tanuku, preparing to launch with verified providers.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "FixHub24" },
      { property: "og:image", content: `${import.meta.env.BASE_URL}icon-512.png` },
      { name: "twitter:card", content: "summary_large_image" },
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
        </FixHub24Provider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
