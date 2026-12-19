import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useFixHub24 } from "./context";
import { DEMO_MODE_ENABLED } from "./demo-mode";
import { PageShell, PageTop, Notice } from "./shared";

/**
 * Honest placeholder for surfaces that have no real (API-backed)
 * implementation yet. Rendered in production instead of demo screens so a
 * route never silently shows fictional data or the wrong workspace.
 */
export function NotAvailablePage({ title }: { title?: string }) {
  const { t } = useFixHub24();
  return (
    <PageShell functionalPreview>
      <main id="main" className="wrap pb-10">
        <PageTop title={title ?? t("notAvailableTitle")} />
        <Notice warning>{t("notAvailableDesc")}</Notice>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/">{t("goHome")}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/services">{t("services")}</Link>
          </Button>
        </div>
      </main>
    </PageShell>
  );
}

/** Renders children only in explicit local demo mode; otherwise fail closed. */
export function DemoOnly({ children, title }: { children: ReactNode; title?: string }) {
  if (!DEMO_MODE_ENABLED) return <NotAvailablePage title={title} />;
  return <>{children}</>;
}
