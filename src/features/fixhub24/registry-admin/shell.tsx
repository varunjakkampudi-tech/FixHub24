import type { ReactNode } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  Grid2X2,
  HeartPulse,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice } from "../shared";
import { adminLinks as links } from "./model";
import { lt, type LocationKey } from "../location-copy";
import type { Locale } from "../locales";
import { DemoPersonaEntry, DemoPersonaSwitchLink } from "../demo-pages/shared";

// Every rail link carries an icon: at tablet width the rail collapses to
// icon-only (labels visually hidden), so a text-only link would be blank.
const railIcons: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  tracking: ClipboardList,
  analytics: BarChart3,
  logs: ScrollText,
  health: HeartPulse,
  communications: MessageSquare,
  cities: MapPin,
  categories: Grid2X2,
  services: Wrench,
  merchants: Store,
  leads: Users,
  dispatch: Truck,
  users: UserRound,
  technicians: ShieldCheck,
  operations: Activity,
  pricing: Wallet,
  notifications: Bell,
  support: Building2,
  audit: ScrollText,
  settings: Settings,
};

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
        <div className="workspace-rail">
          <p className="workspace-rail-title">
            {locale === "te-IN" ? "ప్రివ్యూ నిర్వహణ" : "Preview administration"}
          </p>
          <nav aria-label={locale === "te-IN" ? "ప్రివ్యూ నిర్వహణ నావిగేషన్" : "Preview administration navigation"}>
            {visibleLinks.map(([to, k]) => {
              const Icon = railIcons[k] ?? LayoutDashboard;
              return (
                <Link
                  key={`${to}:${k}`}
                  to={to}
                  title={t(k)}
                  aria-label={t(k)}
                  activeOptions={{ exact: true }}
                  aria-current={currentPage === k ? "page" : undefined}
                  className={currentPage === k ? "active" : ""}
                >
                  <Icon aria-hidden="true" />
                  <span>{t(k)}</span>
                </Link>
              );
            })}
            <DemoPersonaSwitchLink />
          </nav>
        </div>
        <div className="workspace-main">
          <PageTop
            title={`${locale === "te-IN" ? "ప్రివ్యూ నిర్వహణ" : "Preview administration"} · ${lt((currentPage in { ...Object.fromEntries(links.map(([, k]) => [k, true])) } ? currentPage : "dashboard") as LocationKey, locale)}`}
            desc={t("terms")}
          />
          {!allowed ? (
            <>
              <Notice warning>
                {locale === "te-IN"
                  ? "ఈ ప్రివ్యూ పాత్రకు అనుమతి లేదు. పాత్రను మార్చండి."
                  : "This preview role cannot open this screen. Switch persona."}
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
