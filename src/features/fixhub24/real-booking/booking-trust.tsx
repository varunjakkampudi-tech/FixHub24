import { useRef, useState } from "react";
import { BadgeCheck, FileText, LifeBuoy, RotateCcw, ShieldAlert, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "../api-client";
import { useFixHub24 } from "../context";
import type { Booking } from "./types";

/** Technician identity card: real assigned name only; initials placeholder, no invented photo/rating. */
export function TechnicianIdentityCard({ booking }: { booking: Booking }) {
  const { t } = useFixHub24();
  if (!booking.business_name && !booking.technician_name) return null;
  const name = booking.technician_name ?? booking.business_name ?? "";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
  return (
    <section className="mt-5 flex items-center gap-4 rounded-xl border p-4" aria-labelledby="technician-card-title">
      <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-bold">
        {initials || <UserRound />}
      </div>
      <div>
        <h3 id="technician-card-title" className="font-semibold">{t("trustWhoIsComing")}</h3>
        <p className="font-medium">{name}</p>
        {booking.business_name && booking.technician_name && <p className="text-sm text-muted-foreground">{booking.business_name}</p>}
        {booking.merchant_verified ? (
          <p className="mt-1 flex items-center gap-1 text-sm font-medium"><BadgeCheck aria-hidden="true" className="h-4 w-4" />{t("trustVerifiedProvider")}</p>
        ) : <p className="mt-1 text-sm text-muted-foreground">{t("trustCheckIdentity")}</p>}
        <p className="mt-1 text-xs text-muted-foreground">{t("trustRefuseMismatch")}</p>
      </div>
    </section>
  );
}

/** SOS/support quick action: real support ticket tied to booking; honest pilot hours wording. */
export function SosSupportAction({ bookingId }: { bookingId: string }) {
  const { t } = useFixHub24();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const key = useRef(crypto.randomUUID());
  async function submit() {
    if (message.trim().length < 10 || state === "busy") return;
    setState("busy");
    try {
      await apiRequest("/api/v1/support/requests", {
        method: "POST", headers: { "Idempotency-Key": key.current },
        body: JSON.stringify({ subject: "Urgent help with my booking", message: message.trim(), bookingId }),
      });
      setState("done");
    } catch { setState("error"); }
  }
  return (
    <section className="mt-5 rounded-xl border p-4" aria-labelledby="sos-title">
      <h3 id="sos-title" className="flex items-center gap-2 font-semibold"><ShieldAlert aria-hidden="true" className="h-5 w-5" />{t("trustNeedHelpNow")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("trustSosHonest")}</p>
      {!open ? <Button className="mt-3" variant="outline" onClick={() => setOpen(true)}><LifeBuoy aria-hidden="true" className="mr-2 h-4 w-4" />{t("trustRequestUrgentHelp")}</Button> : (
        <div className="mt-3 space-y-3">
          <label className="block text-sm" htmlFor="sos-message">{t("trustWhatHappened")}</label>
          <textarea id="sos-message" aria-describedby="sos-message-hint" className="min-h-24 w-full rounded-md border bg-background p-3" maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
          <p id="sos-message-hint" className="text-xs text-muted-foreground">{t("trustDescribeProblem")}</p>
          <Button disabled={message.trim().length < 10 || state === "busy"} onClick={() => void submit()}>{state === "busy" ? t("bookingSaving") : t("trustSendToSupport")}</Button>
          {state === "done" && <p role="status" className="text-sm">{t("trustSupportReceived")}</p>}
          {state === "error" && <p role="alert" className="text-sm">{t("trustSupportFailed")}</p>}
        </div>
      )}
    </section>
  );
}

/** Rework/warranty request on completed bookings via real dispute API (service_quality). */
export function ReworkRequest({ booking, onRaised }: { booking: Booking; onRaised: () => void }) {
  const { t } = useFixHub24();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"rework" | "warranty">("rework");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  // After a successful raise the parent flips the booking to "disputed";
  // keep the confirmation visible instead of unmounting it instantly.
  if (booking.status !== "completed" && state !== "done") return null;
  async function submit() {
    if (message.trim().length < 10 || state === "busy") return;
    setState("busy");
    try {
      await apiRequest(`/api/v1/customer/bookings/${encodeURIComponent(booking.id)}/disputes`, {
        method: "POST",
        body: JSON.stringify({ category: "service_quality", description: `${kind === "rework" ? "Rework request" : "Warranty claim"}: ${message.trim()}` }),
      });
      setState("done"); onRaised();
    } catch { setState("error"); }
  }
  return (
    <section className="mt-5 rounded-xl border p-4" aria-labelledby="rework-title">
      <h3 id="rework-title" className="flex items-center gap-2 font-semibold"><RotateCcw aria-hidden="true" className="h-5 w-5" />{t("trustProblemAfterWork")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("trustReworkHonest")}</p>
      {state === "done" ? (
        <p role="status" className="mt-3 rounded-lg border p-3 text-sm font-medium">{t("trustReworkReceived")}</p>
      ) : !open ? <Button className="mt-3" variant="outline" onClick={() => setOpen(true)}>{t("trustRequestRework")}</Button> : (
        <div className="mt-3 space-y-3">
          <fieldset><legend className="text-sm font-medium">{t("trustRequestType")}</legend>
            <div className="mt-2 flex gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="rework-kind" checked={kind === "rework"} onChange={() => setKind("rework")} />{t("trustRework")}</label>
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="rework-kind" checked={kind === "warranty"} onChange={() => setKind("warranty")} />{t("trustWarranty")}</label>
            </div></fieldset>
          <label className="block text-sm" htmlFor="rework-message">{t("trustDescribeProblem")}</label>
          <textarea id="rework-message" aria-describedby="rework-message-hint" className="min-h-24 w-full rounded-md border bg-background p-3" maxLength={1900} value={message} onChange={(e) => setMessage(e.target.value)} />
          <p id="rework-message-hint" className="text-xs text-muted-foreground">{t("trustDescribeProblem")}</p>
          <Button disabled={message.trim().length < 10 || state === "busy"} onClick={() => void submit()}>{state === "busy" ? t("bookingSaving") : t("trustSubmitRequest")}</Button>
          {state === "error" && <p role="alert" className="text-sm">{t("trustReworkFailed")}</p>}
        </div>
      )}
    </section>
  );
}

export function InvoiceEmphasis() {
  const { t } = useFixHub24();
  return <p className="mt-3 flex items-start gap-2 text-sm"><FileText aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span>{t("trustInvoiceEmphasis")}</span></p>;
}

