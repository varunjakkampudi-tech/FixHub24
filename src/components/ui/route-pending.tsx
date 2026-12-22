import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

// Bilingual on purpose, like DemoHydration: the pending screen can render
// before the stored language choice is known, so its text is identical on
// server and client in either locale (no hydration mismatch, no flash of
// the wrong language). Telugu first, matching the first-visit default.
const loadingLabel = "లోడ్ అవుతోంది… · Loading…";

/**
 * Route pending screen (router `defaultPendingComponent`): a page-shaped
 * skeleton in Theme A so a slow route chunk never shows a blank page or a
 * bare spinner. Announced once via role="status"; the skeleton blocks are
 * decorative and hidden from assistive tech.
 */
export function RoutePending() {
  return (
    <main
      id="main"
      role="status"
      aria-busy="true"
      aria-label={loadingLabel}
      className="route-pending wrap"
    >
      <p className="route-pending-label">
        <span className="route-pending-brand" aria-hidden="true">
          FixHub24
        </span>
        <span>{loadingLabel}</span>
      </p>
      <div aria-hidden="true">
        <Skeleton className="h-9 w-2/3 max-w-md" />
        <Skeleton className="mt-3 h-4 w-full max-w-lg" />
        <Skeleton className="mt-2 h-4 w-1/2 max-w-sm" />
        <div className="route-pending-grid">
          {[0, 1, 2].map((item) => (
            <div key={item} className="route-pending-card">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <Skeleton className="mt-4 h-5 w-2/3" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-4/5" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-6 h-11 w-44" />
      </div>
    </main>
  );
}

/**
 * Thin navigation progress bar pinned to the top of the viewport while the
 * router is loading the next route. Delayed 120ms so instant navigations
 * never flash it; the sweep itself is CSS and stops under reduced motion.
 */
export function NavigationProgress() {
  const isLoading = useRouterState({ select: (state) => state.isLoading });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isLoading) return;
    const timer = window.setTimeout(() => setVisible(true), 120);
    return () => {
      window.clearTimeout(timer);
      setVisible(false);
    };
  }, [isLoading]);

  if (!isLoading || !visible) return null;
  return (
    <div className="nav-progress" role="progressbar" aria-label={loadingLabel} aria-busy="true">
      <span className="nav-progress-bar" aria-hidden="true" />
    </div>
  );
}
