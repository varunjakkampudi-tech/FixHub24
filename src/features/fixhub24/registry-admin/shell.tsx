import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice } from "../shared";
import { adminLinks as links } from "./model";
import { lt, type LocationKey } from "../location-copy";
import type { Locale } from "../locales";
import { DemoPersonaEntry, DemoPersonaSwitchLink } from "../demo-pages/shared";

/** Page frame for registry admin: title, role gate, nav rail and search. */
export function RegistryAdminShell({
  locale,
  currentPage,
  allowed,
  admin,
  query,
  setQuery,
  content,
  showUndo,
  onUndo,
  error,
  storeError,
  t,
  children,
}: {
  locale: Locale;
  currentPage: string;
  allowed: boolean;
  admin: boolean;
  query: string;
  setQuery: (value: string) => void;
  content: ReactNode;
  showUndo: boolean;
  onUndo: () => void;
  error: string;
  storeError: string;
  t: (k: LocationKey) => string;
  children: ReactNode;
}) {
  const visibleLinks = links.filter(
    ([, k]) =>
      admin || ["dashboard", "leads", "dispatch", "support", "notifications", "audit"].includes(k),
  );
  return (
    <PageShell role="admin">
      <main id="main" className="workspace">
        <aside className="workspace-rail">
          <p className="workspace-rail-title">
            {locale === "te-IN" ? "డెమో నిర్వహణ" : "Demo administration"}
          </p>
          <nav aria-label={t("dashboard")}>
            {visibleLinks.map(([to, k]) => (
              <Link
                key={`${to}:${k}`}
                to={to}
                title={t(k)}
                aria-label={t(k)}
                aria-current={currentPage === k ? "page" : undefined}
                className={currentPage === k ? "active" : ""}
              >
                <span>{t(k)}</span>
              </Link>
            ))}
            <DemoPersonaSwitchLink />
          </nav>
        </aside>
        <div className="workspace-main">
          <PageTop
            title={`${locale === "te-IN" ? "డెమో నిర్వహణ" : "Demo administration"} · ${lt((currentPage in { ...Object.fromEntries(links.map(([, k]) => [k, true])) } ? currentPage : "dashboard") as LocationKey, locale)}`}
            desc={t("terms")}
          />
          {!allowed ? (
            <>
              <Notice warning>
                {locale === "te-IN"
                  ? "ఈ డెమో పాత్రకు అనుమతి లేదు. పాత్రను మార్చండి."
                  : "This demo role cannot open this screen. Switch persona."}
              </Notice>
              <DemoPersonaEntry role="admin" />
            </>
          ) : (
            <div className="min-w-0">
              <label className="form-label">
                {t("searchRecords")}
                <input
                  className="form-input mt-2 mb-6"
                  value={query}
                  maxLength={120}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {content}
              {showUndo && (
                <Button
                  className="mt-6"
                  variant="outline"
                  onClick={() => {
                    onUndo();
                  }}
                >
                  {t("undo")}
                </Button>
              )}
              {(error || storeError) && (
                <p role="alert" className="text-destructive my-3">
                  {error || storeError}
                </p>
              )}
            </div>
          )}
          {children}
        </div>
      </main>
    </PageShell>
  );
}
