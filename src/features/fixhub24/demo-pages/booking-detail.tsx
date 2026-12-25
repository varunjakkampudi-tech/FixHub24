import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice, Modal } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, type DemoKey, categoryLabel, eventLabel, statusLabel } from "../demo-copy";
import { PriceBreakdown } from "../demo-price";
import { money, type Booking, type Command, type Status } from "../demo-model";
import { DemoOnly } from "../not-available";
import { DemoWorkspace } from "./shared";
import { formattedAddress, offerState } from "../location-model";
import { lt } from "../location-copy";
import { canOpenAssignedDirections, googleMapsDirectionsUrl } from "../map-adapter";

export function DemoBookingDetail({ booking }: { booking: Booking }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const d = (k: DemoKey) => dt(k, locale);
  const [labor, setLabor] = useState(String((booking.quote ?? booking.estimate).labor));
  const [parts, setParts] = useState(String((booking.quote ?? booking.estimate).parts));
  const [tech, setTech] = useState(
    demo.state.personas.find((t) => t.role === "technician" && t.merchantId === booking.merchantId)
      ?.id ?? "",
  );
  const [issue, setIssue] = useState("");
  const [date, setDate] = useState(booking.date);
  const [confirm, setConfirm] = useState(false);
  const [action, setAction] = useState<Command["type"]>("cancel");
  const owner = booking.customerId === demo.persona?.id;
  const merchant = demo.persona?.role === "merchant";
  const myMerchant = merchant && booking.merchantId === demo.persona?.merchantId;
  const technician = demo.persona?.id === booking.technicianId;
  const ops = demo.persona?.role === "admin" || demo.persona?.role === "operations";
  const offered = merchant && booking.offers.includes(demo.persona?.merchantId ?? "");
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const pending =
    !booking.merchantId &&
    ["awaiting_response", "matching"].includes(booking.status) &&
    booking.expiresAt > clock &&
    !booking.declined.includes(demo.persona?.merchantId ?? "");
  const call = (type: Command["type"], payload: Record<string, unknown> = {}) =>
    demo.act({ type, bookingId: booking.id, payload });
  const next: Record<string, Status> = {
    scheduled: "travel",
    travel: "arrived",
    arrived: "inspection",
    approved: "in_progress",
    in_progress: "complete",
  };
  const visible = owner || myMerchant || offered || technician || ops;
  if (!visible) return <Notice warning>{d("permission")}</Notice>;
  return (
    <div className="content-grid demo-booking-detail">
      <section>
        <span className="status" data-status={booking.status}>
          {offered && !myMerchant
            ? lt(
                offerState(booking, demo.persona?.merchantId ?? "") as
                  | "closed"
                  | "offered"
                  | "viewed"
                  | "declined"
                  | "expired"
                  | "cancelled"
                  | "no_availability",
                locale,
              )
            : statusLabel(booking.status, locale)}{" "}
          · PREVIEW
        </span>
        <h2 className="mt-4">
          {booking.id} · {categoryLabel(booking.category, locale)}
        </h2>
        <p className="text-xs my-3">{lt("private", locale)}</p>
        {booking.location &&
          (owner || myMerchant || technician || demo.persona?.role === "admin") && (
            <div className="my-4">
              <strong>{lt("address", locale)}</strong>
              <p>{formattedAddress(booking.location, demo.state, locale)}</p>
              <p>
                {booking.location.lat}, {booking.location.lng} · PREVIEW
              </p>
              {canOpenAssignedDirections(booking, demo.persona) && (
                <div className="mt-3">
                  <Button asChild variant="outline">
                    <a
                      href={googleMapsDirectionsUrl(booking.location)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {dt("openDirections", locale)}
                      <span className="sr-only">
                        {" "}
                        ({locale === "te-IN" ? "కొత్త ట్యాబ్‌లో తెరుచుకుంటుంది" : "opens in a new tab"})
                      </span>
                    </a>
                  </Button>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {dt("directionsPrivacy", locale)}
                  </p>
                </div>
              )}
            </div>
          )}
        {offered && !booking.viewed?.includes(demo.persona?.merchantId ?? "") && (
          <Button variant="outline" onClick={() => call("view")}>
            {lt("viewedAction", locale)}
          </Button>
        )}
        <dl className="demo-details">
          <div>
            <dt>{d("zone")}</dt>
            <dd>{booking.zone} · PREVIEW</dd>
          </div>
          <div>
            <dt>{d("date")}</dt>
            <dd>
              {booking.date} ·{" "}
              {booking.slot === "morning"
                ? locale === "te-IN"
                  ? "ఉదయం"
                  : "Morning"
                : booking.slot === "afternoon"
                  ? locale === "te-IN"
                    ? "మధ్యాహ్నం"
                    : "Afternoon"
                  : locale === "te-IN"
                    ? "సాయంత్రం"
                    : "Evening"}
            </dd>
          </div>
          <div>
            <dt>{d("problem")}</dt>
            <dd>{booking.problem}</dd>
          </div>
          {booking.merchantId && (!merchant || myMerchant) && (
            <div>
              <dt>{d("merchant")}</dt>
              <dd>{demo.state.merchants.find((m) => m.id === booking.merchantId)?.name}</dd>
            </div>
          )}
          {booking.technicianId && (!merchant || myMerchant) && (
            <div>
              <dt>{d("technician")}</dt>
              <dd>{demo.state.personas.find((p) => p.id === booking.technicianId)?.name}</dd>
            </div>
          )}
        </dl>
        {offered && !booking.merchantId && (
          <p>
            {d("expiry")}:{" "}
            {new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(booking.expiresAt)}
          </p>
        )}
        {offered && !myMerchant && !pending && <Notice warning>{d("closed")}</Notice>}
        {offered && booking.merchantId && !myMerchant && (
          <Button variant="outline" disabled={demo.busy} onClick={() => call("accept")}>
            {locale === "te-IN" ? "పాత అంగీకారాన్ని పరీక్షించండి" : "Test stale acceptance"}
          </Button>
        )}
        {offered && !booking.merchantId && booking.expiresAt <= clock && (
          <Notice warning>{d("expired")}</Notice>
        )}
        {offered && pending && (
          <div className="demo-action-row">
            <Button disabled={demo.busy} onClick={() => call("accept")}>
              {d("accept")}
            </Button>
            <Button variant="outline" disabled={demo.busy} onClick={() => call("decline")}>
              {d("decline")}
            </Button>
          </div>
        )}
        {myMerchant && ["accepted", "scheduled"].includes(booking.status) && (
          <div className="form-group">
            <label htmlFor="assign-technician" className="form-label">
              {d("team")}
            </label>
            <select
              id="assign-technician"
              className="form-input"
              value={tech}
              onChange={(e) => setTech(e.target.value)}
            >
              <option value="">—</option>
              {demo.state.personas
                .filter(
                  (p) =>
                    p.role === "technician" &&
                    p.merchantId === booking.merchantId &&
                    !p.deactivated &&
                    !p.unavailable,
                )
                .map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
            <Button
              disabled={demo.busy || !tech}
              onClick={() => call("assign", { technicianId: tech })}
            >
              {d("assign")}
            </Button>
          </div>
        )}
        {technician && next[booking.status] && (
          <Button
            className="demo-status-action"
            disabled={demo.busy}
            onClick={() => call("status", { status: next[booking.status] })}
          >
            {statusLabel(next[booking.status] ?? "travel", locale)}
          </Button>
        )}
        {(technician || myMerchant) &&
          ["inspection", "awaiting_quote", "quote_rejected", "approved"].includes(
            booking.status,
          ) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                call("quote", { labor: Number(labor), parts: Number(parts) });
              }}
            >
              <h3 className="my-4">{d("quote")}</h3>
              <div className="demo-form-pair">
                <label className="form-label">
                  {d("labor")}
                  <input
                    className="form-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={labor}
                    onChange={(e) => setLabor(e.target.value)}
                  />
                </label>
                <label className="form-label">
                  {d("parts")}
                  <input
                    className="form-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={parts}
                    onChange={(e) => setParts(e.target.value)}
                  />
                </label>
              </div>
              <Notice warning>{d("confirmed")}</Notice>
              <Button type="submit" disabled={demo.busy}>
                {d("quote")}
              </Button>
            </form>
          )}
        {owner && booking.status === "awaiting_quote" && (
          <div className="demo-action-row">
            <Button
              disabled={demo.busy}
              onClick={() => {
                setAction("approve");
                setConfirm(true);
              }}
            >
              {d("approve")}
            </Button>
            <Button
              variant="outline"
              disabled={demo.busy}
              onClick={() => call("reject", { quoteVersion: booking.quoteVersion })}
            >
              {d("reject")}
            </Button>
          </div>
        )}
        {owner &&
          ["no_availability", "expired", "matching", "awaiting_response"].includes(
            booking.status,
          ) && (
            <div className="form-group">
              <label htmlFor="demo-reschedule" className="form-label">
                {d("date")}
              </label>
              <input
                id="demo-reschedule"
                type="date"
                className="form-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <Button
                variant="outline"
                disabled={demo.busy}
                onClick={() => call("reschedule", { date })}
              >
                {d("reschedule")}
              </Button>
            </div>
          )}
        {(owner || myMerchant || ops) &&
          !["cancelled", "complete", "disputed"].includes(booking.status) && (
            <Button
              variant="outline"
              onClick={() => {
                setAction("cancel");
                setConfirm(true);
              }}
            >
              {d("cancel")}
            </Button>
          )}
        {ops && pending && (
          <Button variant="outline" disabled={demo.busy} onClick={() => call("expire")}>
            {d("expiryScenario")}
          </Button>
        )}
        <h3 className="mt-7">{d("timeline")}</h3>
        <ol className="demo-timeline">
          {booking.timeline.map((e, i) => (
            <li key={i}>
              <strong>{eventLabel(e.event, locale)}</strong>
              <span>
                {new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(
                  e.at,
                )}{" "}
                · {offered && !myMerchant && e.actor !== demo.persona?.id ? "PREVIEW" : e.actor}
              </span>
            </li>
          ))}
        </ol>
        <div className="form-group">
          <label htmlFor="demo-issue" className="form-label">
            {d("issue")}
          </label>
          <textarea
            id="demo-issue"
            className="form-input"
            value={issue}
            onChange={(e) => setIssue(e.target.value)}
            maxLength={500}
          />
          <div className="demo-action-row">
            <Button
              variant="outline"
              disabled={demo.busy || !issue.trim()}
              onClick={() => call("support", { message: issue })}
            >
              {d("support")}
            </Button>
            {owner && booking.status === "complete" && (
              <Button
                variant="outline"
                disabled={!issue.trim() || demo.busy}
                onClick={() => call("dispute", { message: issue })}
              >
                {statusLabel("disputed", locale)}
              </Button>
            )}
          </div>
        </div>
        {demo.error && <Notice error>{demo.error}</Notice>}
      </section>
      <aside className="summary-panel" aria-label={d("total")}>
        <h2>{d("total")}</h2>
        <PriceBreakdown price={booking.quote ?? booking.estimate} merchant={merchant || ops} />
        {booking.approvedQuote && (
          <Notice>
            {d("confirmed")} {money(booking.approvedQuote.total, locale)}
          </Notice>
        )}
        <p className="mt-4 text-xs">{d("cancelNotice")}</p>
        <p className="mt-3 text-xs">{d("noRefund")}</p>
      </aside>
      <Modal
        open={confirm}
        onOpenChange={setConfirm}
        title={d(action === "approve" ? "approve" : "cancel")}
        description={
          action === "approve"
            ? `${money(booking.quote?.total ?? 0, locale)} · ${d("confirmed")}`
            : d("cancelNotice")
        }
      >
        <Button
          disabled={demo.busy}
          onClick={async () => {
            await call(action, { quoteVersion: booking.quoteVersion });
            setConfirm(false);
          }}
        >
          {d(action === "approve" ? "approve" : "cancel")}
        </Button>
      </Modal>
    </div>
  );
}

function DemoBookingRouteInner({ id }: { id: string }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const b = demo.state.bookings.find((b) => b.id === (id === "demo" ? demo.lastBookingId : id));
  return (
    <PageShell
      role={demo.persona?.role === "operations" ? "admin" : (demo.persona?.role ?? "customer")}
    >
      <DemoWorkspace
        role={demo.persona?.role === "operations" ? "admin" : (demo.persona?.role ?? "customer")}
      >
        <PageTop title={dt("bookings", locale)} desc={dt("boundary", locale)} />
        {b ? (
          <DemoBookingDetail key={b.id} booking={b} />
        ) : (
          <Notice>{dt("notFound", locale)}</Notice>
        )}
      </DemoWorkspace>
    </PageShell>
  );
}

export function DemoBookingRoute({ id }: { id: string }) {
  return (
    <DemoOnly>
      <DemoBookingRouteInner id={id} />
    </DemoOnly>
  );
}
