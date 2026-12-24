import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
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
  money,
  totalOf,
  useLoad,
  type ApiRecord,
} from "./real-shared";
import { googleMapsAddressDirectionsUrl, googleMapsDirectionsUrl } from "./real-merchant";
import { BookingChat } from "./booking-chat";
import { BookingPhotos } from "./booking-photos";

const PAGE_LIMIT = 20;

function directionsHref(job: ApiRecord): string | null {
  const latitude = Number(job.latitude);
  const longitude = Number(job.longitude);
  try {
    if (job.latitude != null && job.longitude != null && Number.isFinite(latitude))
      return googleMapsDirectionsUrl(latitude, longitude);
    const address = field(job, "address_text", "address");
    const locality = field(job, "locality");
    if (address || locality) return googleMapsAddressDirectionsUrl(address, locality);
  } catch {
    return null;
  }
  return null;
}

function QuoteForm({
  jobId,
  busy,
  onSubmit,
  contextLabel,
}: {
  jobId: string;
  busy: boolean;
  onSubmit: (jobId: string, payload: Record<string, unknown>) => Promise<void>;
  contextLabel?: string;
}) {
  const { t } = useFixHub24();
  const named = (label: string) => (contextLabel ? `${label}: ${contextLabel}` : label);
  const [visit, setVisit] = useState("");
  const [labour, setLabour] = useState("");
  const [parts, setParts] = useState("");
  const [note, setNote] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    await onSubmit(jobId, {
      visitPricePaise: Math.round(Number(visit) * 100),
      laborEstimatePaise: Math.round(Number(labour) * 100),
      partsEstimatePaise: parts.trim() ? Math.round(Number(parts) * 100) : null,
      note: note.trim(),
    });
  }
  return (
    <form
      onSubmit={submit}
      className="space-y-3 border-t pt-3"
      aria-busy={busy}
      aria-label={named(t("submitQuote"))}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("quoteVisit")}>
          <input
            className="form-input"
            aria-label={named(t("quoteVisit"))}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            required
            value={visit}
            onChange={(event) => setVisit(event.target.value)}
          />
        </Field>
        <Field label={t("quoteLabour")}>
          <input
            className="form-input"
            aria-label={named(t("quoteLabour"))}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            required
            value={labour}
            onChange={(event) => setLabour(event.target.value)}
          />
        </Field>
        <Field label={t("quoteParts")}>
          <input
            className="form-input"
            aria-label={named(t("quoteParts"))}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            value={parts}
            onChange={(event) => setParts(event.target.value)}
          />
        </Field>
      </div>
      <Field label={t("quoteNoteField")}>
        <input
          className="form-input"
          aria-label={named(t("quoteNoteField"))}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <Button
        type="submit"
        variant="outline"
        disabled={busy}
        aria-label={busy ? undefined : named(t("submitQuote"))}
      >
        {busy ? t("savingData") : t("submitQuote")}
      </Button>
    </form>
  );
}

export function TechnicianJobs({ upcomingOnly = false }: { upcomingOnly?: boolean }) {
  const { t, locale } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/technician/jobs?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const all = itemsOf(data, "jobs");
  const jobs = upcomingOnly
    ? all.filter((job) => ["accepted", "scheduled"].includes(field(job, "status")))
    : all;

  async function act(
    jobId: string,
    action: "accept" | "start" | "complete" | "quote",
    payload?: Record<string, unknown>,
  ) {
    setBusyId(jobId);
    setMessage("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/technician/jobs/${encodeURIComponent(jobId)}/${action}`, {
        method: "POST",
        body: JSON.stringify(payload ?? {}),
      });
      setMessage(t("jobActionSaved"));
      reload();
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="space-y-5">
      <PageTop
        title={upcomingOnly ? t("upcoming") : t("todaysJobs")}
        desc={upcomingOnly ? t("upcomingDesc") : undefined}
      />
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={reload} disabled={loading}>
          {t("refreshData")}
        </Button>
      </div>
      <ActionStatus message={message} error={actionError} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !jobs.length ? (
        <EmptyState messageKey="noJobsAssigned" />
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            {jobs.map((job) => {
              const id = field(job, "id");
              const status = field(job, "status");
              const busy = busyId === id;
              const href = directionsHref(job);
              const estimate =
                Number(job.visit_price_paise ?? job.visitPricePaise ?? 0) +
                Number(job.labor_estimate_paise ?? job.laborEstimatePaise ?? 0) +
                Number(job.parts_estimate_paise ?? job.partsEstimatePaise ?? 0);
              return (
                <article key={id} className="space-y-3 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">
                      {field(job, "service_name", "serviceName", "service") || t("services")}
                    </h2>
                    <span className="status" data-status={status}>
                      {status}
                    </span>
                  </div>
                  {field(job, "business_name", "businessName") && (
                    <p className="text-sm text-muted-foreground">
                      {field(job, "business_name", "businessName")}
                    </p>
                  )}
                  <dl className="grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">{t("scheduledTime")}</dt>
                      <dd>
                        {dateTime(
                          job.scheduled_at ?? job.scheduledAt,
                          locale,
                          t("timeNotConfirmed"),
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("estimateLabel")}</dt>
                      <dd>{money(estimate, locale)}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-muted-foreground">{t("serviceAddress")}</dt>
                      <dd>
                        {[
                          field(job, "address_label", "addressLabel"),
                          field(job, "address_text", "address"),
                          field(job, "locality"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </dd>
                    </div>
                  </dl>
                  {href && (
                    <a
                      className="inline-flex min-h-11 items-center rounded-md border px-4 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("directionsLabel")}
                      <span className="sr-only"> ({t("opensInNewTab")})</span>
                    </a>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {["accepted", "scheduled", "assigned", "pending"].includes(status) && (
                      <Button
                        type="button"
                        disabled={busy}
                        aria-label={
                          busy
                            ? undefined
                            : `${t("acceptJob")}: ${field(job, "service_name", "serviceName", "service")}`
                        }
                        onClick={() => void act(id, "accept")}
                      >
                        {busy ? t("savingData") : t("acceptJob")}
                      </Button>
                    )}
                    {status === "accepted" && (
                      <Button
                        type="button"
                        disabled={busy}
                        aria-label={
                          busy
                            ? undefined
                            : `${t("startJob")}: ${field(job, "service_name", "serviceName", "service")}`
                        }
                        onClick={() => void act(id, "start")}
                      >
                        {busy ? t("savingData") : t("startJob")}
                      </Button>
                    )}
                    {status === "in_progress" && (
                      <Button
                        type="button"
                        disabled={busy}
                        aria-label={
                          busy
                            ? undefined
                            : `${t("completeJob")}: ${field(job, "service_name", "serviceName", "service")}`
                        }
                        onClick={() => void act(id, "complete")}
                      >
                        {busy ? t("savingData") : t("completeJob")}
                      </Button>
                    )}
                  </div>
                  {["accepted", "scheduled", "in_progress"].includes(status) && (
                    <QuoteForm
                      jobId={id}
                      busy={busy}
                      contextLabel={field(job, "service_name", "serviceName", "service")}
                      onSubmit={(jobId, payload) => act(jobId, "quote", payload)}
                    />
                  )}
                  {status === "completed" && <Notice>{t("completed")}</Notice>}
                  <BookingPhotos
                    bookingId={id}
                    locale={locale === "te-IN" ? "te-IN" : "en-IN"}
                    contextLabel={field(job, "service_name", "serviceName", "service")}
                  />
                  <BookingChat
                    bookingId={id}
                    contextLabel={field(job, "service_name", "serviceName", "service")}
                  />
                </article>
              );
            })}
          </div>
          <Pagination
            offset={offset}
            limit={PAGE_LIMIT}
            total={totalOf(data, all.length)}
            onChange={setOffset}
          />
        </>
      )}
    </section>
  );
}
