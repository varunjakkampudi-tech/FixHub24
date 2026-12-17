import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import type { MessageKey } from "./locales";
import { Notice, PageTop } from "./shared";
import {
  ActionStatus,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Pagination,
  dateTime,
  errorText,
  field,
  itemsOf,
  totalOf,
  useLoad,
  type ApiRecord,
} from "./real-shared";

const PAGE_LIMIT = 20;
/** Booking states the dispute endpoint accepts (api/lifecycle.ts createDispute). */
const ELIGIBLE_STATUSES = ["accepted", "scheduled", "in_progress", "completed"];

export const disputeCategories = [
  "service_quality",
  "price",
  "no_show",
  "damage",
  "behaviour",
  "other",
] as const;
export type DisputeCategory = (typeof disputeCategories)[number];

const categoryKeys: Record<DisputeCategory, MessageKey> = {
  service_quality: "disputeCategoryServiceQuality",
  price: "disputeCategoryPrice",
  no_show: "disputeCategoryNoShow",
  damage: "disputeCategoryDamage",
  behaviour: "disputeCategoryBehaviour",
  other: "disputeCategoryOther",
};

const statusKeys: Record<string, MessageKey> = {
  open: "disputeStatusOpen",
  in_review: "disputeStatusInReview",
  resolved: "disputeStatusResolved",
  rejected: "disputeStatusRejected",
};

export type DisputeRole = "merchant" | "customer";

function endpoints(role: DisputeRole) {
  return role === "merchant"
    ? {
        list: "/api/v1/merchant/disputes",
        targets: "/api/v1/merchant/jobs?limit=100&offset=0",
        create: (id: string) => `/api/v1/merchant/jobs/${encodeURIComponent(id)}/disputes`,
      }
    : {
        list: "/api/v1/customer/disputes",
        targets: "/api/v1/customer/bookings?limit=100&offset=0",
        create: (id: string) => `/api/v1/customer/bookings/${encodeURIComponent(id)}/disputes`,
      };
}

function targetLabel(item: ApiRecord, locale: string): string {
  const service = field(item, "service_name", "serviceName");
  const status = field(item, "status").replace(/_/g, " ");
  const when = dateTime(item.scheduled_at ?? item.scheduledAt, locale, "");
  return [service, status, when].filter(Boolean).join(" · ") || field(item, "id");
}

/**
 * Real disputes for the signed-in merchant or customer: list from
 * GET /api/v1/{merchant|customer}/disputes and raise via
 * POST /api/v1/merchant/jobs/:id/disputes (or the customer bookings twin).
 * No demo data: every row and option comes from the API.
 */
export function DisputesPanel({ role }: { role: DisputeRole }) {
  const { t, locale } = useFixHub24();
  const api = endpoints(role);
  const [offset, setOffset] = useState(0);
  const disputes = useLoad(
    () => apiRequest<unknown>(`${api.list}?limit=${PAGE_LIMIT}&offset=${offset}`),
    [api.list, offset],
  );
  const targets = useLoad(() => apiRequest<unknown>(api.targets), [api.targets]);
  const items = itemsOf(disputes.data, "disputes");
  const eligible = itemsOf(targets.data).filter(
    (item) => field(item, "id") && ELIGIBLE_STATUSES.includes(field(item, "status")),
  );

  const [targetId, setTargetId] = useState("");
  const [category, setCategory] = useState<DisputeCategory>("service_quality");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!targetId || description.trim().length < 10) return;
    setBusy(true);
    setMessage("");
    setActionError("");
    try {
      await apiRequest(api.create(targetId), {
        method: "POST",
        body: JSON.stringify({ category, description: description.trim() }),
      });
      setTargetId("");
      setDescription("");
      setMessage(t("disputeSubmitted"));
      setOffset(0);
      disputes.reload();
      targets.reload();
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <PageTop title={t("disputesTitle")} desc={t("disputesDesc")} />
      <ActionStatus message={message} error={actionError} />

      <form
        onSubmit={submit}
        className="max-w-2xl space-y-4 rounded-xl border p-4"
        aria-busy={busy}
        aria-label={t("raiseDispute")}
      >
        <h2 className="text-lg font-semibold">{t("raiseDispute")}</h2>
        {targets.loading ? (
          <LoadingState />
        ) : targets.error ? (
          <ErrorState error={targets.error} onRetry={targets.reload} />
        ) : !eligible.length ? (
          <Notice>
            {t(role === "merchant" ? "noEligibleJobsDispute" : "noEligibleBookingsDispute")}
          </Notice>
        ) : (
          <>
            <Field label={t(role === "merchant" ? "disputeJobField" : "disputeBookingField")}>
              <select
                className="form-input"
                required
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
              >
                <option value="">{t("disputeSelectPlaceholder")}</option>
                {eligible.map((item) => (
                  <option key={field(item, "id")} value={field(item, "id")}>
                    {targetLabel(item, locale)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("disputeCategoryField")}>
              <select
                className="form-input"
                value={category}
                onChange={(event) => setCategory(event.target.value as DisputeCategory)}
              >
                {disputeCategories.map((value) => (
                  <option key={value} value={value}>
                    {t(categoryKeys[value])}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("disputeDescriptionField")}>
              <textarea
                className="form-input"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                aria-describedby="dispute-description-hint"
              />
            </Field>
            <p id="dispute-description-hint" className="text-sm text-muted-foreground">
              {t("disputeDescriptionHint")}
            </p>
            <Button type="submit" disabled={busy || !targetId || description.trim().length < 10}>
              {busy ? t("savingData") : t("raiseDispute")}
            </Button>
          </>
        )}
      </form>

      {disputes.loading ? (
        <LoadingState />
      ) : disputes.error ? (
        <ErrorState error={disputes.error} onRetry={disputes.reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noDisputes" />
      ) : (
        <>
          <ul className="space-y-3">
            {items.map((item, index) => {
              const status = field(item, "status");
              const itemCategory = field(item, "category") as DisputeCategory;
              const resolution = field(item, "resolution");
              return (
                <li key={field(item, "id") || String(index)} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="font-semibold">
                      {categoryKeys[itemCategory] ? t(categoryKeys[itemCategory]) : itemCategory}
                    </h3>
                    <span className="rounded-full border px-3 py-1 text-xs font-medium">
                      {statusKeys[status] ? t(statusKeys[status]) : status}
                    </span>
                  </div>
                  {field(item, "description") && (
                    <p className="mt-2 text-sm">{field(item, "description")}</p>
                  )}
                  {resolution && (
                    <p className="mt-2 text-sm">
                      <span className="font-medium">{t("disputeResolutionLabel")}: </span>
                      {resolution}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {field(item, "raised_by_role", "raisedByRole") === role
                      ? t("disputeRaisedByYou")
                      : t("disputeRaisedByOther")}
                    {" · "}
                    {dateTime(item.created_at ?? item.createdAt, locale, "")}
                    {field(item, "booking_id", "bookingId") &&
                      ` · ${t("disputeBookingRef")}: ${field(item, "booking_id", "bookingId").slice(0, 8)}`}
                  </p>
                </li>
              );
            })}
          </ul>
          <Pagination
            offset={offset}
            limit={PAGE_LIMIT}
            total={totalOf(disputes.data, items.length)}
            onChange={setOffset}
          />
        </>
      )}
    </section>
  );
}

export function MerchantDisputes() {
  return <DisputesPanel role="merchant" />;
}

export function CustomerDisputes() {
  return <DisputesPanel role="customer" />;
}
