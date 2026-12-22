import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { apiRequest } from "../api-client";
import { useFixHub24 } from "../context";
import { Notice, PageShell, PageTop } from "../shared";
import { bookingStatusLabel, bookingText, rupees } from "./helpers";
import { BookingLoadingState } from "./loading";
import { serviceRecordDownload } from "./service-record";
import type { Booking } from "./types";
import { RebookButton } from "../real-extras";
import { BookingChat } from "../booking-chat";
import { BookingPhotos } from "../booking-photos";
import {
  InvoiceEmphasis,
  ReworkRequest,
  SosSupportAction,
  TechnicianIdentityCard,
} from "./booking-trust";

export function RealBookingHistory({ detail = false }: { detail?: boolean; mode?: string }) {
  const { locale, t } = useFixHub24();
  const te = locale === "te-IN";
  const path = useRouterState({ select: (state) => state.location.pathname });
  const id = path.split("/")[3] ?? "";
  const currentBookingId = useRef(id);
  const [items, setItems] = useState<Booking[]>([]);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState("");
  // Request key whose load has settled; loading derives from it.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loadKey = JSON.stringify([detail, id, te]);
  const loading = loadedKey !== loadKey;
  const [confirmComplete, setConfirmComplete] = useState(false);
  // Consent is for one exact quote version: if a refresh brings a revised
  // quote (new version/prices), the checkbox must start unticked again.
  const [consentedQuoteVersion, setConsentedQuoteVersion] = useState<string | null>(null);
  const confirmQuote =
    booking?.quote_version != null && consentedQuoteVersion === booking.quote_version;
  const setConfirmQuote = (checked: boolean) =>
    setConsentedQuoteVersion(checked ? (booking?.quote_version ?? null) : null);
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const refreshInFlight = useRef(false);
  const refreshQueued = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  const actionKeys = useRef(new Map<string, string>());
  const recordFile =
    booking?.status === "completed" && booking.customer_quote_accepted
      ? serviceRecordDownload(booking, locale)
      : null;

  useEffect(() => {
    let active = true;
    const request = detail
      ? apiRequest<{ booking: Booking }>(`/api/v1/customer/bookings/${encodeURIComponent(id)}`)
      : apiRequest<{ items: Booking[] }>("/api/v1/customer/bookings");
    request
      .then((result) => {
        if (!active) return;
        if (detail) {
          setBooking((result as { booking: Booking }).booking);
          setLastUpdated(new Date());
        } else setItems((result as { items: Booking[] }).items);
      })
      .catch(() => {
        if (active) setError(bookingText("bookingCouldNotLoadBookings", te ? "te-IN" : "en-IN"));
      })
      .finally(() => {
        if (active) setLoadedKey(loadKey);
      });
    return () => {
      active = false;
    };
  }, [detail, id, te, loadKey]);

  async function refreshBooking() {
    if (!detail || !id) return;
    const requestedId = id;
    if (refreshInFlight.current) {
      refreshQueued.current = true;
      return;
    }
    refreshInFlight.current = true;
    setRefreshing(true);
    setError("");
    try {
      const result = await apiRequest<{ booking: Booking }>(
        `/api/v1/customer/bookings/${encodeURIComponent(requestedId)}`,
      );
      if (currentBookingId.current === requestedId) {
        setBooking(result.booking);
        setLastUpdated(new Date());
      }
    } catch {
      if (currentBookingId.current === requestedId) {
        setError(t("bookingWeCouldNotRefreshThisBooking"));
      }
    } finally {
      setRefreshing(false);
      refreshInFlight.current = false;
      if (refreshQueued.current) {
        refreshQueued.current = false;
        void refreshRef.current();
      }
    }
  }

  // Latest-ref sync after commit, before the polling effect below runs.
  useEffect(() => {
    currentBookingId.current = id;
    refreshRef.current = refreshBooking;
  });

  const polling =
    detail && booking !== null && booking.status !== "completed" && booking.status !== "cancelled";
  useEffect(() => {
    if (!polling) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshRef.current();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshRef.current();
    }, 30_000);
    return () => {
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.clearInterval(timer);
    };
  }, [polling]);

  async function completeBooking() {
    if (!booking || actionBusy || !confirmComplete) return;
    const key = actionKeys.current.get("complete") ?? crypto.randomUUID();
    actionKeys.current.set("complete", key);
    setActionBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest(`/api/v1/customer/bookings/${encodeURIComponent(booking.id)}/complete`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({ confirm: true }),
      });
      actionKeys.current.delete("complete");
      setBooking({ ...booking, status: "completed" });
      setActionMessage(t("bookingCompletionConfirmedYouCanNowRateThe"));
      setConfirmComplete(false);
    } catch {
      setActionError(t("bookingCompletionCouldNotBeSavedPleaseRetry"));
    } finally {
      setActionBusy(false);
    }
  }

  async function approveQuote() {
    if (!booking || !booking.quote_version || actionBusy || !confirmQuote) return;
    const key = actionKeys.current.get("quote") ?? crypto.randomUUID();
    actionKeys.current.set("quote", key);
    setActionBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest(
        `/api/v1/customer/bookings/${encodeURIComponent(booking.id)}/quote-approval`,
        {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ confirm: true, quoteVersion: booking.quote_version }),
        },
      );
      actionKeys.current.delete("quote");
      setBooking({ ...booking, customer_quote_accepted: true });
      setActionMessage(t("bookingYouApprovedTheDisplayedCashPrice"));
      setConfirmQuote(false);
    } catch {
      setActionError(t("bookingQuoteApprovalCouldNotBeSavedPlease"));
    } finally {
      setActionBusy(false);
    }
  }

  async function submitReview() {
    if (!booking || actionBusy || booking.customer_rating != null) return;
    const key = actionKeys.current.get("review") ?? crypto.randomUUID();
    actionKeys.current.set("review", key);
    setActionBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      const result = await apiRequest<{ review: { rating: number; comment: string } }>(
        `/api/v1/customer/bookings/${encodeURIComponent(booking.id)}/review`,
        {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ rating, comment: reviewComment }),
        },
      );
      actionKeys.current.delete("review");
      setBooking({
        ...booking,
        customer_rating: result.review.rating,
        customer_review: result.review.comment,
      });
      setActionMessage(t("bookingThankYouYourRatingHasBeenRecorded"));
    } catch {
      setActionError(t("bookingYourRatingCouldNotBeSavedPlease"));
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <PageShell role="customer" functionalPreview authState="signed-in">
      <main id="main" className="wrap pb-10">
        <PageTop title={t("bookingMyBookings")} />
        {error && (
          <div className="mb-4">
            <Notice error>{error}</Notice>
          </div>
        )}
        {actionError && (
          <div className="mb-4">
            <Notice error>{actionError}</Notice>
          </div>
        )}
        {actionMessage && (
          <div role="status" className="mb-4">
            <Notice>{actionMessage}</Notice>
          </div>
        )}
        {detail && !loading && (
          <div className="mb-4">
            <Button variant="outline" disabled={refreshing} onClick={() => void refreshBooking()}>
              {refreshing ? t("bookingRefreshingStatus") : t("bookingRefreshStatus")}
            </Button>
            {lastUpdated && (
              <p className="mt-2 text-xs text-muted-foreground">
                {t("bookingUpdatedTimeStatusChecksEvery30Seconds").replace(
                  "{time}",
                  new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(lastUpdated),
                )}
              </p>
            )}
          </div>
        )}
        {loading ? (
          <BookingLoadingState detail={detail} locale={locale === "te-IN" ? "te-IN" : "en-IN"} />
        ) : detail ? (
          booking ? (
            <article className="summary-panel">
              <h2 className="text-xl font-semibold">{booking.service_name}</h2>
              <p className="mt-2">
                {t("status")}: {bookingStatusLabel(booking.status, locale)}
              </p>
              {booking.status !== "cancelled" && booking.status !== "disputed" && (
                <ol className="status-timeline" aria-label={t("bookingTrackingTitle")}>
                  {(
                    [
                      ["bookingRequestReceived", 0],
                      ["bookingProviderAccepted", 1],
                      ["work", 2],
                      ["completed", 3],
                    ] as const
                  ).map(([key, step]) => {
                    const current =
                      booking.status === "completed"
                        ? 3
                        : booking.status === "in_progress"
                          ? 2
                          : booking.status === "accepted" || booking.status === "scheduled"
                            ? 1
                            : 0;
                    return (
                      <li
                        key={key}
                        data-state={step < current ? "done" : step === current ? "current" : "todo"}
                        aria-current={step === current ? "step" : undefined}
                      >
                        {t(key)}
                      </li>
                    );
                  })}
                </ol>
              )}
              {(booking.status === "requested" || booking.status === "offered") && (
                <Notice warning>{t("bookingYourRequestIsSavedNotificationsToEligible")}</Notice>
              )}
              <p>
                {booking.address_label} · {booking.locality}
              </p>
              {booking.address_text && <p className="mt-1">{booking.address_text}</p>}
              {booking.business_name && <p>{booking.business_name}</p>}
              <TechnicianIdentityCard booking={booking} />
              <dl className="mt-5 space-y-2">
                <div>
                  <dt className="inline">{t("bookingVisitCharge")}: </dt>
                  <dd className="inline">{rupees(booking.visit_price_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="inline">{t("bookingLabourEstimate")}: </dt>
                  <dd className="inline">{rupees(booking.labor_estimate_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="inline">{t("bookingParts")}: </dt>
                  <dd className="inline">
                    {booking.parts_estimate_paise === null
                      ? t("bookingQuotedAfterInspectionIfNeeded")
                      : rupees(booking.parts_estimate_paise, locale)}
                  </dd>
                </div>
                <div className="border-t pt-2 font-semibold">
                  <dt className="inline">{t("bookingDisplayedEstimate")}: </dt>
                  <dd className="inline">
                    {rupees(
                      booking.visit_price_paise +
                        booking.labor_estimate_paise +
                        (booking.parts_estimate_paise ?? 0),
                      locale,
                    )}
                    {booking.parts_estimate_paise === null && (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        {t("bookingPartsMayBeAdditional")}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
              <Notice>{t("bookingIndicativeEstimateOnlyAcceptTheFinalProvider")}</Notice>
              {booking.status === "accepted" && !booking.customer_quote_accepted && (
                <section
                  className="mt-5 space-y-3 rounded-xl border p-4"
                  aria-labelledby="quote-approval-title"
                >
                  <h3 id="quote-approval-title" className="font-semibold">
                    {t("bookingApproveThePriceBeforeWorkStarts")}
                  </h3>
                  <p id="quote-approval-detail" className="text-sm">
                    {t("bookingThisApprovesTheDisplayedPriceIfA")}
                  </p>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      aria-describedby="quote-approval-detail"
                      checked={confirmQuote}
                      onChange={(event) => setConfirmQuote(event.target.checked)}
                    />
                    <span>{t("bookingIApproveTheDisplayedPriceForCash")}</span>
                  </label>
                  <Button
                    disabled={!confirmQuote || actionBusy}
                    onClick={() => void approveQuote()}
                  >
                    {actionBusy ? t("bookingSaving") : t("bookingApprovePrice")}
                  </Button>
                </section>
              )}
              {booking.status === "accepted" && booking.customer_quote_accepted && (
                <Notice>{t("bookingYouApprovedTheDisplayedCashPriceIf")}</Notice>
              )}
              {booking.status === "in_progress" && (
                <section
                  className="mt-5 space-y-3 rounded-xl border p-4"
                  aria-labelledby="completion-confirmation-title"
                >
                  <h3 id="completion-confirmation-title" className="font-semibold">
                    {t("bookingHasTheServiceBeenCompleted")}
                  </h3>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={confirmComplete}
                      onChange={(event) => setConfirmComplete(event.target.checked)}
                    />
                    <span>{t("bookingIConfirmThatTheServiceWorkIs")}</span>
                  </label>
                  <Button
                    disabled={!confirmComplete || actionBusy}
                    onClick={() => void completeBooking()}
                  >
                    {actionBusy ? t("bookingSaving") : t("bookingConfirmCompletion")}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {t("bookingThisConfirmsServiceCompletionOnlyItDoes")}
                  </p>
                </section>
              )}
              {booking.status === "completed" && booking.customer_rating == null && (
                <section
                  className="mt-5 space-y-3 rounded-xl border p-4"
                  aria-labelledby="rating-title"
                >
                  <h3 id="rating-title" className="font-semibold">
                    {t("bookingRateYourExperience")}
                  </h3>
                  <label className="block text-sm" htmlFor="service-rating">
                    {t("bookingRating15")}
                  </label>
                  <select
                    id="service-rating"
                    className="min-h-11 rounded-md border bg-background px-3"
                    value={rating}
                    onChange={(event) => setRating(Number(event.target.value))}
                  >
                    {[5, 4, 3, 2, 1].map((value) => (
                      <option key={value} value={value}>
                        {value} / 5
                      </option>
                    ))}
                  </select>
                  <label className="block text-sm" htmlFor="service-review">
                    {t("bookingCommentOptional")}
                  </label>
                  <textarea
                    id="service-review"
                    className="min-h-24 w-full rounded-md border bg-background p-3"
                    maxLength={1000}
                    value={reviewComment}
                    onChange={(event) => setReviewComment(event.target.value)}
                  />
                  <Button disabled={actionBusy} onClick={() => void submitReview()}>
                    {actionBusy ? t("bookingSaving") : t("bookingSubmitRating")}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {t("bookingYourReviewIsStoredPrivatelyPublicDisplay")}
                  </p>
                </section>
              )}
              {booking.customer_rating != null && (
                <div className="mt-5 rounded-xl border p-4">
                  <h3 className="font-semibold">
                    {t("bookingYourReview")}: {booking.customer_rating}/5
                  </h3>
                  {booking.customer_review && (
                    <p className="mt-2 whitespace-pre-wrap">{booking.customer_review}</p>
                  )}
                </div>
              )}
              {booking.status === "completed" && booking.customer_quote_accepted && (
                <section
                  className="app-bill mt-5 text-left"
                  aria-labelledby="service-record-title"
                  aria-describedby="service-record-limit"
                >
                  <div className="app-bill-heading">
                    <div>
                      <h3 id="service-record-title" className="app-h2">
                        {t("bookingServiceRecord")}
                      </h3>
                      <p className="app-muted">
                        {t("disputeBookingRef")}: {booking.id}
                      </p>
                    </div>
                    <span className="app-demo-badge">{t("bookingRECORD")}</span>
                  </div>
                  <p className="app-muted">
                    {t("serviceLabel")}: {booking.service_name}
                  </p>
                  {booking.business_name && (
                    <p className="app-muted">
                      {t("bookingProvider")}: {booking.business_name}
                    </p>
                  )}
                  <p className="app-muted">
                    {t("bookingLocality")}: {booking.address_label} · {booking.locality}
                  </p>
                  {booking.created_at && (
                    <p className="app-muted">
                      {t("bookingBookingDate")}:{" "}
                      {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
                        new Date(booking.created_at),
                      )}
                    </p>
                  )}
                  <dl className="app-bill-lines">
                    <div>
                      <dt>{t("bookingVisitCharge")}</dt>
                      <dd>{rupees(booking.visit_price_paise, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("bookingLabourEstimate")}</dt>
                      <dd>{rupees(booking.labor_estimate_paise, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("bookingParts")}</dt>
                      <dd>
                        {booking.parts_estimate_paise === null
                          ? t("bookingSeparateQuoteRequired")
                          : rupees(booking.parts_estimate_paise, locale)}
                      </dd>
                    </div>
                    <div className="app-bill-total">
                      <dt>{t("bookingDisplayedQuoteTotal")}</dt>
                      <dd>
                        {rupees(
                          booking.visit_price_paise +
                            booking.labor_estimate_paise +
                            (booking.parts_estimate_paise ?? 0),
                          locale,
                        )}
                      </dd>
                    </div>
                  </dl>
                  <InvoiceEmphasis />
                  <p id="service-record-limit" className="app-note">
                    {t("bookingThisIsAFixHub24ServiceRecordOnly")}
                  </p>
                  <div className="app-bill-actions">
                    {recordFile && (
                      <Button asChild variant="outline" className="app-cta">
                        <a href={recordFile.href} download={recordFile.filename}>
                          {t("bookingDownloadServiceRecordTxt")}
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="app-cta"
                      onClick={() => window.print()}
                    >
                      {t("bookingPrintSaveAsPDF")}
                    </Button>
                    <p className="app-small">{t("bookingChooseSaveAsPDFInYourBrowser")}</p>
                  </div>
                </section>
              )}
              <ReworkRequest
                booking={booking}
                onRaised={() => setBooking({ ...booking, status: "disputed" })}
              />
              {booking.status !== "completed" && booking.status !== "cancelled" && (
                <SosSupportAction bookingId={booking.id} />
              )}
              <div className="mt-4 flex gap-3">
                <Button asChild variant="outline">
                  <Link to="/contact">{t("bookingContactSupport")}</Link>
                </Button>
                <Button asChild>
                  <Link to="/customer/book/new">{t("bookingRequestAnotherService")}</Link>
                </Button>
                <RebookButton bookingId={booking.id} status={booking.status} />
              </div>
              <div className="mt-6 space-y-6">
                <BookingPhotos
                  bookingId={booking.id}
                  locale={locale === "te-IN" ? "te-IN" : "en-IN"}
                />
                <BookingChat bookingId={booking.id} />
              </div>
            </article>
          ) : (
            <Notice>{t("bookingThisBookingWasNotFound")}</Notice>
          )
        ) : (
          <>
            <Button asChild className="mb-5">
              <Link to="/customer/book/new">{t("bookingRequestAService")}</Link>
            </Button>
            {items.length === 0 ? (
              <Notice>{t("noAdminBookings")}</Notice>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {items.map((item) => (
                  <Link
                    key={item.id}
                    className="summary-panel block"
                    to="/customer/bookings/$id"
                    params={{ id: item.id }}
                  >
                    <h2 className="font-semibold">{item.service_name}</h2>
                    <p>
                      {bookingStatusLabel(item.status, locale)} · {item.address_label},{" "}
                      {item.locality}
                    </p>
                    <p>
                      {rupees(item.visit_price_paise + item.labor_estimate_paise, locale)} ·{" "}
                      {t("bookingPartsQuotedSeparatelyIfNeededCash")}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </PageShell>
  );
}
