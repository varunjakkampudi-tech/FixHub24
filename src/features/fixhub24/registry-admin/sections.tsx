import { Link } from "@tanstack/react-router";
import { MapPin, UserRound, Wallet, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "../shared";
import { calculate, money, type DemoState } from "../demo-model";
import { placeLabel, ratesFor } from "../location-model";
import type { LocationKey } from "../location-copy";
import { statusLabel, categoryLabel, eventLabel } from "../demo-copy";

type SectionProps = {
  state: DemoState;
  query: string;
  locale: string;
  t: (k: LocationKey) => string;
};

export function SupportSection({
  state,
  query,
  t,
  onToggleTicket,
}: SectionProps & { onToggleTicket: (ticket: DemoState["tickets"][number]) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {state.tickets
        .filter((s) => `${s.id} ${s.message}`.toLowerCase().includes(query.toLowerCase()))
        .map((ticket) => (
          <article className="service-card" key={ticket.id}>
            <h3>{ticket.id}</h3>
            <p>{ticket.message}</p>
            <p>{t(ticket.status === "resolved" ? "resolved" : "open")}</p>
            <Button variant="outline" onClick={() => onToggleTicket(ticket)}>
              {t(ticket.status === "resolved" ? "open" : "resolved")}
            </Button>
            <Button asChild variant="ghost">
              <Link to="/admin/leads/$id" params={{ id: ticket.bookingId }}>
                {t("details")}
              </Link>
            </Button>
          </article>
        ))}
    </div>
  );
}

export function AuditSection({ state, query, locale, t }: SectionProps) {
  return (
    <section>
      <h2>{t("audit")}</h2>
      {state.registry.history
        .filter((h) =>
          `${h.entity} ${h.id} ${h.reason}`.toLowerCase().includes(query.toLowerCase()),
        )
        .map((h, i) => (
          <article key={i} className="border-b py-4">
            <strong>{h.id}</strong>
            <p>{h.reason}</p>
            <p className="text-xs">
              {new Intl.DateTimeFormat(locale, {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(h.at)}{" "}
              · {h.actor}
            </p>
          </article>
        ))}
      <h3 className="mt-6">{t("notifications")}</h3>
      {state.audit.map((e) => (
        <p className="border-b py-3" key={e.id}>
          {e.bookingId} · {e.actor} · {eventLabel(e.event, locale)}
        </p>
      ))}
    </section>
  );
}

export function TrackingSection({
  state,
  query,
  locale,
  t,
  trackingFilter,
  setTrackingFilter,
}: SectionProps & {
  trackingFilter: string;
  setTrackingFilter: (value: string) => void;
}) {
  const list = state.bookings.filter((b) => {
    if (trackingFilter !== "all" && b.status !== trackingFilter) return false;
    if (query && !`${b.id} ${b.problem} ${b.cityName}`.toLowerCase().includes(query.toLowerCase()))
      return false;
    return true;
  });
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {locale === "te-IN" ? "ప్రత్యక్ష పని ట్రాకింగ్ బోర్డు" : "Live Job Tracking & Telemetry Board"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {locale === "te-IN"
              ? "కస్టమర్ అభ్యర్థనలు, పంపిన ఆఫర్లు, ప్రయాణం, పని పూర్తి వివరాలు ఒకే చోట."
              : "End-to-end operational visibility into customer requests, dispatched offers, active travel, and fulfillment."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["all", "matching", "accepted", "travel", "in_progress", "complete"] as const).map(
            (st) => (
              <Button
                key={st}
                size="sm"
                variant={trackingFilter === st ? "default" : "outline"}
                onClick={() => setTrackingFilter(st)}
              >
                {st === "all"
                  ? locale === "te-IN"
                    ? "అన్ని పనులు"
                    : "All Jobs"
                  : statusLabel(st, locale)}
              </Button>
            ),
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((job) => {
          const assignedMerchant = state.merchants.find((m) => m.id === job.merchantId);
          return (
            <div key={job.id} className="service-card p-4 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <span className="text-xs font-mono text-muted-foreground">{job.id}</span>
                    <h3 className="font-semibold text-base mt-0.5">{job.problem}</h3>
                  </div>
                  <span className="inline-block rounded px-2 py-0.5 text-xs font-semibold bg-primary/10 text-primary">
                    {statusLabel(job.status, locale)}
                  </span>
                </div>
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>
                    <MapPin aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{" "}
                    Location:{" "}
                    <strong>
                      {placeLabel(job.cityName ?? "Tanuku", locale)} · {job.zone}
                    </strong>
                  </p>
                  <p>
                    <Wrench aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{" "}
                    Service: <strong>{categoryLabel(job.category, locale)}</strong>
                  </p>
                  <p>
                    <UserRound
                      aria-hidden="true"
                      className="mr-1 inline h-3.5 w-3.5 align-[-2px]"
                    />{" "}
                    Assigned:{" "}
                    <strong>
                      {assignedMerchant ? assignedMerchant.name : "Awaiting Acceptance"}
                    </strong>
                  </p>
                  <p>
                    <Wallet aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{" "}
                    Estimate:{" "}
                    <strong>
                      {money(
                        calculate(
                          ratesFor(
                            state,
                            job.cityId ?? "tanuku",
                            job.serviceId ?? job.category,
                            job.category,
                          ),
                        ).total,
                      )}
                    </strong>
                  </p>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t flex justify-between items-center">
                <span className="text-[11px] text-muted-foreground">
                  {job.date} · {job.slot}
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin/leads/$id" params={{ id: job.id }}>
                    {t("details")}
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      {!list.length && <p className="text-muted-foreground text-sm">{t("noData")}</p>}
    </section>
  );
}

export function SettingsSection({ t }: { t: (k: LocationKey) => string }) {
  return (
    <>
      <Notice>{t("boundary")}</Notice>
      <Notice warning>{t("mapsPending")}</Notice>
      <Button asChild>
        <Link to="/demo">{t("reset")}</Link>
      </Button>
    </>
  );
}

export function DashboardSection({ state, locale, t }: Omit<SectionProps, "query">) {
  return (
    <>
      <Notice>{t("fixture")}</Notice>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 my-6">
        {(
          [
            ["cities", state.registry.cities.filter((c) => c.status === "active").length],
            ["services", state.registry.services.filter((s) => !s.archived).length],
            ["pending", state.merchants.filter((m) => m.status === "pending").length],
            ["leads", state.bookings.length],
          ] as const
        ).map(([k, n]) => (
          <article key={k} className="service-card">
            <strong className="text-3xl font-mono tabular-nums">
              {new Intl.NumberFormat(locale).format(n)}
            </strong>
            <h2>{t(k)}</h2>
          </article>
        ))}
      </div>
      <h2>{t("leads")}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {[...new Set(state.bookings.map((b) => b.status))].map((status) => (
          <p className="border-b py-3" key={status}>
            {statusLabel(status, locale)} ·{" "}
            {state.bookings.filter((b) => b.status === status).length}
          </p>
        ))}
      </div>
      <h2 className="mt-6">{t("dispatch")}</h2>
      {state.bookings
        .filter((b) => ["no_availability", "expired", "disputed"].includes(b.status))
        .map((b) => (
          <p className="py-2" key={b.id}>
            <Link className="text-link" to="/admin/leads/$id" params={{ id: b.id }}>
              {b.id} · {statusLabel(b.status, locale)}
            </Link>
          </p>
        ))}
    </>
  );
}
