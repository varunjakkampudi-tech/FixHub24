import { Link } from "@tanstack/react-router";
import { Bell, Check, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoOnly } from "../not-available";
import { L, useApp, Top, AppShell, initials, flow, statusLabel } from "./shared";

function AppTrackDemo({ id }: { id: string }) {
  const { tr, locale, state } = useApp();
  const b = state.bookings.find((x) => x.id === id);
  if (!b)
    return (
      <AppShell>
        <Top />
        <p className="app-empty">{tr("Booking not found.", "బుకింగ్ కనబడలేదు.")}</p>
      </AppShell>
    );
  const idx = flow.findIndex((x) => x.keys.includes(b.status));
  const m = state.merchants.find((x) => x.id === b.merchantId);
  const tech = state.personas.find((p) => p.id === b.technicianId);
  return (
    <AppShell>
      <Top
        title={tr("Service status", "సేవ స్థితి")}
        right={<span className="app-muted text-xs">{b.id}</span>}
      />
      <section className="app-body">
        {idx < 0 && (
          <p className="app-error" role="status">
            {statusLabel(b, locale)}
          </p>
        )}
        <ol className="app-timeline" aria-live="polite">
          {flow.map((f, i) => (
            <li
              key={f.en}
              className={i < idx || b.status === "complete" ? "done" : i === idx ? "now" : ""}
            >
              <span className="dot">{i < idx || b.status === "complete" ? <Check /> : null}</span>
              <span>{L(locale, f.en, f.te)}</span>
            </li>
          ))}
        </ol>
        {m && (
          <div className="app-pro-head card">
            <span className="app-avatar">{initials(m.name)}</span>
            <span className="min-w-0">
              <strong>{m.name}</strong>
              <span className="app-muted">
                {tech
                  ? tech.name
                  : tr("Technician not assigned yet", "నిపుణుడిని ఇంకా కేటాయించలేదు")}
              </span>
            </span>
            <Link
              to="/communications/conversation"
              className="app-icon-btn"
              aria-label={tr("Messages (DEMO)", "సందేశాలు (DEMO)")}
            >
              <Bell />
            </Link>
          </div>
        )}
        <div
          className="app-map-demo"
          role="img"
          aria-label={tr(
            "DEMO map placeholder — no live tracking",
            "DEMO మ్యాప్ — ప్రత్యక్ష ట్రాకింగ్ లేదు",
          )}
        >
          <MapPin aria-hidden="true" />
          <span>
            {tr(
              "DEMO preview · live tracking is not connected",
              "DEMO ప్రివ్యూ · ప్రత్యక్ష ట్రాకింగ్ అనుసంధానించలేదు",
            )}
          </span>
        </div>
        {b.status === "awaiting_quote" && (
          <Button asChild className="app-cta">
            <Link to="/customer/bookings/$id/quote" params={{ id: b.id }}>
              {tr("Review quote", "కోట్‌ను సమీక్షించండి")}
            </Link>
          </Button>
        )}
        {b.status === "complete" && (
          <Button asChild className="app-cta">
            <Link to="/app/complete/$id" params={{ id: b.id }}>
              {tr("Rate your experience", "మీ అనుభవాన్ని రేట్ చేయండి")}
            </Link>
          </Button>
        )}
        <div className="app-links">
          <Link to="/customer/bookings/$id/cancel" params={{ id: b.id }} className="text-link">
            {tr("Cancel request", "అభ్యర్థనను రద్దు చేయండి")}
          </Link>
          <Link to="/demo" className="text-link">
            {tr(
              "Advance as merchant/technician (Demo Center)",
              "వ్యాపారి/నిపుణుడిగా కొనసాగండి (డెమో సెంటర్)",
            )}
          </Link>
        </div>
      </section>
    </AppShell>
  );
}

/* ---------- 11. Completed ---------- */

export function AppTrack({ id }: { id: string }) {
  return (
    <DemoOnly>
      <AppTrackDemo id={id} />
    </DemoOnly>
  );
}
