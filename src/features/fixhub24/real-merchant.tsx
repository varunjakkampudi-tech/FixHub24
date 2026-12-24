import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import { Notice, PageTop } from "./shared";
import { BookingChat } from "./booking-chat";
import { BookingPhotos } from "./booking-photos";

type Offer = {
  offer_id: string;
  booking_id: string;
  service_name: string;
  category: string;
  scheduled_at: string | null;
  locality: string;
  visit_estimate_paise: number;
  labor_estimate_paise: number;
  expires_at: string | null;
};

type Job = {
  id: string;
  status: string;
  scheduled_at: string | null;
  service_name: string;
  address_label: string;
  address_text: string;
  locality: string;
  latitude: number | null;
  longitude: number | null;
  visit_price_paise: number;
  labor_estimate_paise: number;
  parts_estimate_paise: number | null;
  customer_quote_accepted: boolean;
};

export function googleMapsDirectionsUrl(latitude: number, longitude: number): string {
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error("Coordinates are outside the valid range.");
  }
  const query = new URLSearchParams({ api: "1", destination: `${latitude},${longitude}` });
  return `https://www.google.com/maps/dir/?${query.toString()}`;
}

export function googleMapsAddressDirectionsUrl(address: string, locality: string): string {
  const destination = [address.trim(), locality.trim()].filter(Boolean).join(", ");
  if (!destination) throw new Error("A service address is required for directions.");
  const query = new URLSearchParams({ api: "1", destination });
  return `https://www.google.com/maps/dir/?${query.toString()}`;
}

function money(paise: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

function dateLabel(value: string | null, locale: string, fallback: string) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? fallback
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function RealMerchantPage({ page }: { page: "requests" | "jobs" }) {
  const { locale } = useFixHub24();
  const te = locale === "te-IN";
  const [offers, setOffers] = useState<Offer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingOffer, setPendingOffer] = useState<string | null>(null);
  const [pendingJob, setPendingJob] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const loadInFlight = useRef(false);
  const reloadRequested = useRef(false);
  const loadRef = useRef<(showLoader?: boolean) => Promise<void>>(async () => {});
  const retryKeys = useRef(new Map<string, string>());
  const jobRetryKeys = useRef(new Map<string, string>());

  async function load(showLoader = false) {
    if (loadInFlight.current) {
      reloadRequested.current = true;
      return;
    }
    loadInFlight.current = true;
    if (showLoader) setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      if (page === "requests") {
        const result = await apiRequest<{ items: Offer[] }>("/api/v1/merchant/offers");
        setOffers(result.items);
      } else {
        const result = await apiRequest<{ items: Job[] }>("/api/v1/merchant/jobs");
        setJobs(result.items);
      }
      setLastUpdated(new Date());
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? te
            ? "ఈ ఖాతాకు వ్యాపారి పనుల అనుమతి లేదు."
            : "This account is not authorized for merchant work."
          : cause instanceof Error
            ? cause.message
            : te
              ? "ఇప్పుడే లోడ్ చేయలేకపోయాం."
              : "We could not load this page right now.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
      loadInFlight.current = false;
      if (reloadRequested.current) {
        reloadRequested.current = false;
        void loadRef.current();
      }
    }
  }

  // Latest-ref sync after commit; declared before the load effect so a
  // page change always loads with the newest closure.
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    void loadRef.current(true);
    if (page !== "requests") return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadRef.current();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadRef.current();
    }, 30_000);
    return () => {
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.clearInterval(timer);
    };
  }, [page]);

  async function respond(offerId: string, decision: "accept" | "decline") {
    const key = `${offerId}:${decision}`;
    const idempotencyKey = retryKeys.current.get(key) ?? crypto.randomUUID();
    retryKeys.current.set(key, idempotencyKey);
    setPendingOffer(offerId);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/v1/merchant/offers/${encodeURIComponent(offerId)}/response`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ decision }),
      });
      retryKeys.current.delete(key);
      setMessage(
        decision === "accept"
          ? te
            ? "పని మీకు కేటాయించబడింది. పూర్తి చిరునామా నా పనుల్లో అందుబాటులో ఉంది."
            : "You accepted the job. Its service address is now available under My jobs."
          : te
            ? "మీరు అభ్యర్థనను తిరస్కరించారు."
            : "You declined this offer.",
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : te
            ? "స్పందన నమోదు కాలేదు. మళ్లీ ప్రయత్నించండి."
            : "Your response was not recorded. Please retry.",
      );
    } finally {
      setPendingOffer(null);
    }
  }

  async function startJob(jobId: string) {
    const key = jobRetryKeys.current.get(jobId) ?? crypto.randomUUID();
    jobRetryKeys.current.set(jobId, key);
    setPendingJob(jobId);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/v1/merchant/jobs/${encodeURIComponent(jobId)}/start`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
      });
      jobRetryKeys.current.delete(jobId);
      setMessage(te ? "పని ప్రారంభించినట్లు నమోదు అయింది." : "Job marked as in progress.");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : te
            ? "పని స్థితిని మార్చలేకపోయాం."
            : "We could not update the job status.",
      );
    } finally {
      setPendingJob(null);
    }
  }

  return (
    <section className="space-y-5">
      <PageTop
        title={
          page === "requests"
            ? te
              ? "కొత్త పని అభ్యర్థనలు"
              : "Incoming work"
            : te
              ? "నా పనులు"
              : "My jobs"
        }
        desc={
          page === "requests"
            ? te
              ? "మీ ధృవీకరించిన సేవలకు, సేవా ప్రాంతానికి సరిపడే పెండింగ్ ఆఫర్‌లు మాత్రమే ఇక్కడ కనిపిస్తాయి."
              : "Only pending offers for your verified services and service area appear here."
            : te
              ? "మీ వ్యాపారి ఖాతాకు కేటాయించిన పనుల పూర్తి సేవా చిరునామాలు మాత్రమే చూపిస్తాం."
              : "Full service addresses are shown only for jobs assigned to your merchant account."
        }
      />
      <div className="flex justify-end">
        <Button variant="outline" onClick={() => void load()} disabled={loading || refreshing}>
          {refreshing ? (te ? "రిఫ్రెష్ అవుతోంది…" : "Refreshing…") : te ? "రిఫ్రెష్ చేయండి" : "Refresh"}
        </Button>
      </div>
      {page === "requests" && lastUpdated && (
        <p className="text-right text-xs text-muted-foreground" aria-live="off">
          {te
            ? `చివరిగా నవీకరించిన సమయం ${new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(lastUpdated)} · ఈ పేజీ తెరిచి ఉన్నప్పుడు 30 సెకన్లకు ఒకసారి తనిఖీ చేస్తుంది`
            : `Updated ${new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(lastUpdated)} · checks every 30 seconds while this page is open`}
        </p>
      )}
      {error && <Notice error>{error}</Notice>}
      {message && (
        <div role="status">
          <Notice>{message}</Notice>
        </div>
      )}
      <Notice warning>
        {page === "requests"
          ? te
            ? "బాహ్య WhatsApp/పుష్ నోటిఫికేషన్లు ఏర్పాటుపై ఆధారపడతాయి. ఈ పేజీ తెరిచి ఉన్నప్పుడు ఆఫర్లు రిఫ్రెష్ అవుతాయి; బ్రౌజర్ మూసి ఉన్నప్పుడు సందేశం అందుతుందని హామీ లేదు."
            : "External WhatsApp/push notifications depend on configuration. Offers refresh while this page is open; delivery is not guaranteed when the browser is closed."
          : te
            ? "బాహ్య WhatsApp/పుష్ నోటిఫికేషన్లు ఏర్పాటుపై ఆధారపడతాయి."
            : "External WhatsApp/push notifications depend on configuration."}
      </Notice>
      {loading ? (
        <div
          role="status"
          aria-label={te ? "పనులు లోడ్ అవుతున్నాయి" : "Loading work"}
          className="space-y-3"
        >
          {[0, 1].map((item) => (
            <div
              key={item}
              className="skeleton h-36 rounded-xl border border-border"
            />
          ))}
        </div>
      ) : page === "requests" ? (
        offers.length ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {offers.map((offer) => (
              <article key={offer.offer_id} className="summary-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="status" data-status="new">
                    {te ? "కొత్త అభ్యర్థన" : "New offer"}
                  </span>
                  {offer.expires_at && (
                    <span className="text-xs text-muted-foreground">
                      {te ? "గడువు" : "Expires"}: {dateLabel(offer.expires_at, locale, "—")}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-semibold">{offer.service_name}</h2>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">{te ? "ప్రాంతం" : "Locality"}</dt>
                    <dd>{offer.locality}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{te ? "సమయం" : "Requested time"}</dt>
                    <dd>
                      {dateLabel(
                        offer.scheduled_at,
                        locale,
                        te ? "తక్షణ సేవ" : "As soon as available",
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      {te ? "సందర్శన రుసుము" : "Visit charge"}
                    </dt>
                    <dd>{money(offer.visit_estimate_paise, locale)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{te ? "కూలీ అంచనా" : "Labour estimate"}</dt>
                    <dd>{money(offer.labor_estimate_paise, locale)}</dd>
                  </div>
                </dl>
                <p className="text-xs text-muted-foreground">
                  {te
                    ? "పని వివరాలు, తుది కోట్‌ను కస్టమర్‌తో నిర్ధారించండి. ఈ అభ్యర్థన ఇంకా మీకు కేటాయించబడలేదు."
                    : "Confirm job details and the final price with the customer. Accepting claims this request for your business."}
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  <Button
                    disabled={pendingOffer !== null}
                    aria-label={
                      pendingOffer === offer.offer_id
                        ? undefined
                        : `${te ? "అంగీకరించండి" : "Accept offer"}: ${offer.service_name} · ${offer.locality}`
                    }
                    onClick={() => void respond(offer.offer_id, "accept")}
                  >
                    {pendingOffer === offer.offer_id
                      ? te
                        ? "సేవ్ అవుతోంది…"
                        : "Saving…"
                      : te
                        ? "అంగీకరించండి"
                        : "Accept offer"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={pendingOffer !== null}
                    aria-label={`${te ? "తిరస్కరించండి" : "Decline"}: ${offer.service_name} · ${offer.locality}`}
                    onClick={() => void respond(offer.offer_id, "decline")}
                  >
                    {te ? "తిరస్కరించండి" : "Decline"}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div role="status">
            <Notice>
              {te
                ? "మీ ధృవీకరించిన సేవలకు ప్రస్తుతం కొత్త అభ్యర్థనలు లేవు."
                : "No matching offers are available right now. Refresh later to check again."}
            </Notice>
          </div>
        )
      ) : jobs.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {jobs.map((job) => (
            <article key={job.id} className="summary-panel space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{job.service_name}</h2>
                <span className="status" data-status={job.status}>
                  {job.status}
                </span>
              </div>
              <p className="text-sm">
                {job.address_label} · {job.locality}
              </p>
              <p className="text-sm">{job.address_text}</p>
              <p className="text-sm text-muted-foreground">
                {dateLabel(job.scheduled_at, locale, te ? "సమయం నిర్ధారణ కాలేదు" : "Time not confirmed")}
              </p>
              <p className="text-sm">
                {te ? "చూపించిన అంచనా" : "Displayed estimate"}:{" "}
                {money(
                  job.visit_price_paise +
                    job.labor_estimate_paise +
                    (job.parts_estimate_paise ?? 0),
                  locale,
                )}{" "}
                ·{" "}
                {job.parts_estimate_paise === null
                  ? te
                    ? "విడిభాగాలు అదనంగా ఉండవచ్చు"
                    : "parts may be additional"
                  : te
                    ? "విడిభాగాలతో సహా"
                    : "including parts"}
              </p>
              {job.latitude !== null && job.longitude !== null ? (
                <a
                  className="inline-flex min-h-11 items-center rounded-md border px-4 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  href={googleMapsDirectionsUrl(Number(job.latitude), Number(job.longitude))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {te ? "Google Mapsలో దారి చూడండి" : "Open directions in Google Maps"}
                  <span className="sr-only">
                    {" "}
                    ({te ? "కొత్త ట్యాబ్‌లో తెరుచుకుంటుంది" : "opens in a new tab"})
                  </span>
                </a>
              ) : (
                (job.address_text.trim() || job.locality.trim()) && (
                  <a
                    className="inline-flex min-h-11 items-center rounded-md border px-4 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    href={googleMapsAddressDirectionsUrl(job.address_text, job.locality)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {te ? "చిరునామాను Google Mapsలో చూడండి" : "Open address in Google Maps"}
                    <span className="sr-only">
                      {" "}
                      ({te ? "కొత్త ట్యాబ్‌లో తెరుచుకుంటుంది" : "opens in a new tab"})
                    </span>
                  </a>
                )
              )}
              {job.status === "accepted" && !job.customer_quote_accepted && (
                <p className="text-sm text-muted-foreground">
                  {te
                    ? "కస్టమర్ చూపించిన కోట్‌ను ఆమోదించే వరకు వేచి ఉండి, తరువాత పని ప్రారంభించండి."
                    : "Wait for the customer to approve the displayed price before starting work."}
                </p>
              )}
              {job.status === "accepted" && job.customer_quote_accepted && (
                <Button
                  disabled={pendingJob !== null}
                  aria-label={
                    pendingJob === job.id
                      ? undefined
                      : `${te ? "పని ప్రారంభించండి" : "Start job"}: ${job.service_name} · ${job.locality}`
                  }
                  onClick={() => void startJob(job.id)}
                >
                  {pendingJob === job.id
                    ? te
                      ? "సేవ్ అవుతోంది…"
                      : "Saving…"
                    : te
                      ? "పని ప్రారంభించండి"
                      : "Start job"}
                </Button>
              )}
              {job.status === "in_progress" && (
                <p className="text-sm text-muted-foreground">
                  {te
                    ? "పని పూర్తయ్యాక కస్టమర్ పూర్తయినట్లు నిర్ధారిస్తారు."
                    : "The customer will confirm completion after the work is finished."}
                </p>
              )}
              <BookingPhotos
                bookingId={job.id}
                locale={locale === "te-IN" ? "te-IN" : "en-IN"}
                contextLabel={`${job.service_name} · ${job.locality}`}
              />
              <BookingChat
                bookingId={job.id}
                contextLabel={`${job.service_name} · ${job.locality}`}
              />
            </article>
          ))}
        </div>
      ) : (
        <div role="status">
          <Notice>
            {te
              ? "మీకు కేటాయించిన పనులు ఇంకా లేవు."
              : "Accepted jobs assigned to your business will appear here."}
          </Notice>
        </div>
      )}
    </section>
  );
}
