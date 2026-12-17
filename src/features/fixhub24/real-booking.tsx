import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import { Notice, PageShell, PageTop } from "./shared";
import { googleMapsPinUrl } from "./map-adapter";

type Service = { id: string; name: string; category: string; description: string };
type Address = {
  id: string;
  label: string;
  address: string;
  locality: string;
  latitude: number | null;
  longitude: number | null;
};
type PricePreview = {
  available: boolean;
  currency: "INR";
  paymentMethod: "cash_on_completion";
  minTotalPaise: number | null;
  maxTotalPaise: number | null;
  partsIncluded: false;
};
type Booking = {
  id: string;
  status: string;
  created_at?: string;
  scheduled_at: string | null;
  customer_note?: string;
  visit_price_paise: number;
  labor_estimate_paise: number;
  parts_estimate_paise: number | null;
  currency: string;
  payment_method: string;
  service_name: string;
  address_label: string;
  address_text?: string;
  locality: string;
  business_name?: string | null;
  quote_version?: string;
  customer_quote_accepted?: boolean;
  customer_rating?: number | null;
  customer_review?: string | null;
};

function rupees(paise: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

function bookingStatusLabel(status: string, locale: string) {
  const labels: Record<string, [string, string]> = {
    requested: ["Request received", "అభ్యర్థన అందింది"],
    offered: ["Waiting for a provider", "సేవా ప్రదాత కోసం వేచి ఉంది"],
    accepted: ["Provider accepted", "ప్రదాత అంగీకరించారు"],
    scheduled: ["Scheduled", "సమయం ఖరారైంది"],
    in_progress: ["Work in progress", "పని జరుగుతోంది"],
    completed: ["Completed", "పూర్తయింది"],
    cancelled: ["Cancelled", "రద్దు చేయబడింది"],
    disputed: ["Disputed", "వివాదంలో ఉంది"],
  };
  return (
    labels[status]?.[locale === "te-IN" ? 1 : 0] ??
    (locale === "te-IN" ? "స్థితి నవీకరణ" : "Status update")
  );
}

function BookingLoadingState({ detail, locale }: { detail: boolean; locale: string }) {
  const te = locale === "te-IN";
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">
        {detail
          ? te
            ? "బుకింగ్ వివరాలు లోడ్ అవుతున్నాయి"
            : "Loading booking details…"
          : te
            ? "బుకింగ్‌లు లోడ్ అవుతున్నాయి"
            : "Loading your bookings…"}
      </span>
      <div aria-hidden="true">
        {detail ? (
          <article className="summary-panel space-y-4">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-5/6" />
            <div className="space-y-3 rounded-xl border p-4">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-44" />
            </div>
          </article>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((index) => (
              <article key={index} className="summary-panel space-y-4">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-4 w-3/4" />
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function serviceRecordDownload(booking: Booking, locale: string) {
  const te = locale === "te-IN";
  const safeLine = (value: string) =>
    value.replace(/[\r\n\u0000-\u001f\u007f]/g, " ").slice(0, 160);
  const reference = safeLine(booking.id).trim() || "record";
  const lines = [
    te ? "ఫిక్స్ హబ్ — సేవా రికార్డు · స్థానిక డెమో" : "FIXHUB2424 — SERVICE RECORD · LOCAL DEMO",
    te
      ? "ఇది పన్ను ఇన్వాయిస్ లేదా చెల్లింపు రసీదు కాదు."
      : "This is not a tax invoice or payment receipt.",
    `${te ? "బుకింగ్ సూచన" : "Booking reference"}: ${reference}`,
    `${te ? "సేవ" : "Service"}: ${safeLine(booking.service_name)}`,
    ...(booking.business_name
      ? [`${te ? "సేవా ప్రదాత" : "Provider"}: ${safeLine(booking.business_name)}`]
      : []),
    `${te ? "సేవా ప్రాంతం" : "Service locality"}: ${safeLine(booking.locality)}`,
    "",
    `${te ? "పరిశీలన ఛార్జీ" : "Visit charge"}: ${rupees(booking.visit_price_paise, locale)}`,
    `${te ? "శ్రమ అంచనా" : "Labour estimate"}: ${rupees(booking.labor_estimate_paise, locale)}`,
    `${te ? "భాగాలు" : "Parts"}: ${
      booking.parts_estimate_paise === null
        ? te
          ? "వేరే కోట్ అవసరం; మొత్తంలో చేర్చలేదు"
          : "Separate quote required; not included in displayed total"
        : rupees(booking.parts_estimate_paise, locale)
    }`,
    `${te ? "ప్రదర్శించిన కోట్ మొత్తం" : "Displayed quote total"}: ${rupees(booking.visit_price_paise + booking.labor_estimate_paise + (booking.parts_estimate_paise ?? 0), locale)}`,
    `${te ? "వసూలు విధానం" : "Collection method"}: ${te ? "పని పూర్తయ్యాక నగదు" : "Cash on completion"}`,
    `${te ? "చెల్లింపు స్థితి" : "Payment status"}: ${te ? "నమోదు చేయలేదు" : "Not recorded"}`,
    `${te ? "పన్ను" : "Tax"}: ${te ? "ఈ స్థానిక డెమో రికార్డులో చేర్చలేదు" : "Not included in this local demo record"}`,
    "",
    te
      ? "నగదు వసూలు స్థితి ధృవీకరించలేదు. ఇది చెల్లింపు రుజువు లేదా పన్ను ఇన్వాయిస్ కాదు."
      : "Cash collection status is not verified. This is not proof of payment or a tax invoice.",
  ].join("\r\n");
  const filenameReference =
    reference
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "record";
  return {
    filename: `fixhub24-service-record-${filenameReference}.txt`,
    href: `data:text/plain;charset=utf-8,${encodeURIComponent(lines)}`,
  };
}

function errorMessage(error: unknown, fallback: string, noProvider: string) {
  return error instanceof ApiError && error.code === "NO_ELIGIBLE_PROVIDER"
    ? noProvider
    : error instanceof Error
      ? error.message
      : fallback;
}

export function RealBookingPage() {
  const { locale } = useFixHub24();
  const navigate = useNavigate();
  const te = locale === "te-IN";
  const [services, setServices] = useState<Service[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  // Locale round whose initial load has settled; loading derives from it.
  const [initialDataLoadedFor, setInitialDataLoadedFor] = useState<boolean | null>(null);
  const initialDataLoading = initialDataLoadedFor !== te;
  const [serviceId, setServiceId] = useState("");
  const [addressId, setAddressId] = useState("");
  const [label, setLabel] = useState("Home");
  const [addressText, setAddressText] = useState("");
  const [locality, setLocality] = useState("Tanuku");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [latitudeInput, setLatitudeInput] = useState("");
  const [longitudeInput, setLongitudeInput] = useState("");
  const [locationMessage, setLocationMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const locationRequestRef = useRef(0);
  const [note, setNote] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedAddress, setSavedAddress] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  // Preview result tagged with the service/address pair it was fetched for;
  // idle/loading derive from the current selection, so a stale price for a
  // previous selection can never render.
  const [pricePreviewResult, setPricePreviewResult] = useState<{
    key: string;
    preview: PricePreview | null;
    status: "ready" | "unavailable";
  } | null>(null);
  const pricePreviewKey = serviceId && addressId ? `${serviceId}|${addressId}` : "";
  const pricePreview =
    pricePreviewResult?.key === pricePreviewKey ? pricePreviewResult.preview : null;
  const pricePreviewStatus: "idle" | "loading" | "ready" | "unavailable" = !pricePreviewKey
    ? "idle"
    : pricePreviewResult?.key === pricePreviewKey
      ? pricePreviewResult.status
      : "loading";
  const validCoordinates =
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;

  useEffect(
    () => () => {
      locationRequestRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ items: Service[] }>("/api/v1/services"),
      apiRequest<{ items: Address[] }>("/api/v1/customer/addresses"),
    ])
      .then(([serviceResult, addressResult]) => {
        if (!active) return;
        setServices(serviceResult.items);
        setAddresses(addressResult.items);
        setServiceId(serviceResult.items[0]?.id ?? "");
        const firstAddress = addressResult.items[0];
        setAddressId(firstAddress?.id ?? "");
        if (firstAddress) {
          setLabel(firstAddress.label);
          setAddressText(firstAddress.address);
          setLocality(firstAddress.locality);
          setLatitude(firstAddress.latitude);
          setLongitude(firstAddress.longitude);
          setLatitudeInput(firstAddress.latitude === null ? "" : String(firstAddress.latitude));
          setLongitudeInput(firstAddress.longitude === null ? "" : String(firstAddress.longitude));
          setSavedAddress(true);
        }
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : te
                ? "సేవలను లోడ్ చేయలేకపోయాం."
                : "Could not load services and saved addresses.",
          );
      })
      .finally(() => {
        if (active) setInitialDataLoadedFor(te);
      });
    return () => {
      active = false;
    };
  }, [te]);

  useEffect(() => {
    if (!serviceId || !addressId) return;
    let active = true;
    const key = `${serviceId}|${addressId}`;
    const params = new URLSearchParams({ serviceId, addressId });
    apiRequest<PricePreview>(`/api/v1/customer/pricing-preview?${params.toString()}`)
      .then((preview) => {
        if (active) setPricePreviewResult({ key, preview, status: "ready" });
      })
      .catch(() => {
        if (active) setPricePreviewResult({ key, preview: null, status: "unavailable" });
      });
    return () => {
      active = false;
    };
  }, [serviceId, addressId]);

  function useCurrentLocation() {
    const requestId = ++locationRequestRef.current;
    setLocationMessage("");
    if (!navigator.geolocation) {
      setLocating(false);
      setLocationMessage(
        te ? "ఈ పరికరంలో స్థానం అందుబాటులో లేదు." : "Location is not available in this browser.",
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (requestId !== locationRequestRef.current) return;
        setLocating(false);
        setAddressId("");
        setSavedAddress(false);
        setIdempotencyKey("");
        setLatitude(position.coords.latitude);
        setLongitude(position.coords.longitude);
        setLatitudeInput(String(position.coords.latitude));
        setLongitudeInput(String(position.coords.longitude));
        setLocationMessage(
          te
            ? "మీరు ఎంచుకున్న స్థానాన్ని ఫారమ్‌కు జోడించాం."
            : "Your chosen location was added to this address.",
        );
      },
      () => {
        if (requestId !== locationRequestRef.current) return;
        setLocating(false);
        setLocationMessage(
          te
            ? "స్థాన అనుమతి లభించలేదు. చిరునామాతో సరిపోలే పిన్ అక్షాంశం, రేఖాంశాన్ని చేతితో నమోదు చేయండి."
            : "Location permission was not granted. Enter the address-matching pin coordinates manually below.",
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  }

  function cancelLocationRequest() {
    locationRequestRef.current += 1;
    setLocating(false);
  }

  function editServiceAddress(value: string) {
    cancelLocationRequest();
    setAddressText(value);
    setAddressId("");
    setSavedAddress(false);
    setLatitude(null);
    setLongitude(null);
    setLatitudeInput("");
    setLongitudeInput("");
    setIdempotencyKey("");
    setLocationMessage(
      te
        ? "చిరునామా మారింది. ఈ చిరునామాకు సరైన స్థానాన్ని మళ్లీ పంచుకోండి."
        : "Address changed. Share its location again so the map pin cannot point to a different place.",
    );
  }

  function editServiceLocality(value: string) {
    cancelLocationRequest();
    setLocality(value);
    setAddressId("");
    setSavedAddress(false);
    setLatitude(null);
    setLongitude(null);
    setLatitudeInput("");
    setLongitudeInput("");
    setIdempotencyKey("");
    setLocationMessage(
      te
        ? "ప్రాంతం మారింది. ఈ చిరునామాకు సరైన స్థానాన్ని మళ్లీ పంచుకోండి."
        : "Locality changed. Share its location again so the map pin cannot point to a different place.",
    );
  }

  function editCoordinate(axis: "latitude" | "longitude", value: string) {
    cancelLocationRequest();
    const parsed = value.trim() === "" ? null : Number(value);
    if (axis === "latitude") {
      setLatitudeInput(value);
      setLatitude(parsed !== null && Number.isFinite(parsed) ? parsed : null);
    } else {
      setLongitudeInput(value);
      setLongitude(parsed !== null && Number.isFinite(parsed) ? parsed : null);
    }
    setAddressId("");
    setSavedAddress(false);
    setIdempotencyKey("");
    setLocationMessage(
      te
        ? "పిన్ చిరునామాతో సరిపోలుతుందో తనిఖీ చేయండి."
        : "Check that the map pin matches the address before saving.",
    );
  }

  function chooseSavedAddress(id: string) {
    cancelLocationRequest();
    const selected = addresses.find((item) => item.id === id);
    setAddressId(selected?.id ?? "");
    setLabel(selected?.label ?? "Home");
    setAddressText(selected?.address ?? "");
    setLocality(selected?.locality ?? "Tanuku");
    setLatitude(selected?.latitude ?? null);
    setLongitude(selected?.longitude ?? null);
    setLatitudeInput(selected?.latitude == null ? "" : String(selected.latitude));
    setLongitudeInput(selected?.longitude == null ? "" : String(selected.longitude));
    setSavedAddress(Boolean(selected));
    setIdempotencyKey("");
    setLocationMessage("");
  }

  async function saveAddress() {
    if (busy || locating) return;
    if (!validCoordinates) {
      setError(
        te
          ? "చిరునామాను సేవ్ చేయడానికి సరైన అక్షాంశం, రేఖాంశం అవసరం."
          : "Enter a valid latitude and longitude before saving this service address.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setSavedAddress(false);
    try {
      const result = await apiRequest<{ item: Address }>("/api/v1/customer/addresses", {
        method: "POST",
        body: JSON.stringify({
          label,
          address: addressText,
          locality,
          ...(validCoordinates ? { latitude, longitude } : {}),
        }),
      });
      setAddresses((current) => [result.item, ...current]);
      setAddressId(result.item.id);
      setSavedAddress(true);
      setIdempotencyKey("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : te
            ? "చిరునామా సేవ్ కాలేదు."
            : "The address could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locating) return;
    setError("");
    const chosenAddress = addresses.find((item) => item.id === addressId);
    if (!chosenAddress || chosenAddress.latitude === null || chosenAddress.longitude === null) {
      setError(
        te
          ? "సేవా లభ్యతను తనిఖీ చేయడానికి, చిరునామాను సేవ్ చేసే సమయంలో స్థానాన్ని స్పష్టంగా పంచుకోండి."
          : "Share location explicitly when saving the address so provider coverage can be checked.",
      );
      return;
    }
    setBusy(true);
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      const result = await apiRequest<{ booking: { id: string } }>("/api/v1/customer/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({
          serviceId,
          addressId,
          note,
          ...(scheduledAt ? { scheduledAt: new Date(scheduledAt).toISOString() } : {}),
        }),
      });
      await navigate({ to: "/customer/bookings/$id", params: { id: result.booking.id } });
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "IDEMPOTENCY_KEY_REUSED")
        setIdempotencyKey("");
      setError(
        errorMessage(
          cause,
          te ? "అభ్యర్థన పూర్తి కాలేదు." : "The booking request could not be completed.",
          te
            ? "ఈ ప్రాంతంలో ప్రస్తుతం ధృవీకరించిన సేవా ప్రదాతలు లేరు."
            : "No verified service provider is currently available for this service and location.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell role="customer" functionalPreview authState="signed-in">
      <main id="main" className="wrap pb-10">
        <PageTop
          title={te ? "సేవను బుక్ చేయండి" : "Request a home service"}
          desc={
            te
              ? "ధరలు మరియు అందుబాటు సేవా ప్రదాతల ఆధారంగా చూపబడతాయి."
              : "Only verified providers accepting work in your service area can receive your request."
          }
        />
        {error && (
          <div role="alert" className="mb-5">
            <Notice error>{error}</Notice>
          </div>
        )}
        {busy && (
          <p className="mb-4 text-sm text-muted-foreground" role="status" aria-live="polite">
            {te
              ? "మీ అభ్యర్థనను పంపుతున్నాం. దయచేసి వేచి ఉండండి."
              : "Sending your request. Please wait."}
          </p>
        )}
        <div className="content-grid">
          <form className="space-y-5" onSubmit={createBooking} aria-busy={busy}>
            <section className="summary-panel">
              <h2 className="text-lg font-semibold">
                {te ? "సేవను ఎంచుకోండి" : "Choose a service"}
              </h2>
              {initialDataLoading ? (
                <div
                  className="mt-4"
                  role="status"
                  aria-busy="true"
                  aria-label={te ? "సేవలు లోడ్ అవుతున్నాయి" : "Loading services"}
                >
                  <p className="sr-only">{te ? "సేవలు లోడ్ అవుతున్నాయి…" : "Loading services…"}</p>
                  <div
                    aria-hidden="true"
                    className="h-11 animate-pulse motion-reduce:animate-none rounded-md border bg-muted/40"
                  />
                </div>
              ) : (
                <div className="form-group mt-4">
                  <label className="form-label" htmlFor="live-service">
                    {te ? "సేవ" : "Service"}
                  </label>
                  <select
                    id="live-service"
                    className="form-input"
                    required
                    value={serviceId}
                    onChange={(event) => {
                      setServiceId(event.target.value);
                      setIdempotencyKey("");
                    }}
                  >
                    <option value="">{te ? "సేవను ఎంచుకోండి" : "Select a service"}</option>
                    {services.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {te
                  ? "చివరి ఖర్చు పని తనిఖీ మరియు ధర అంగీకారానికి లోబడి ఉంటుంది."
                  : "A provider confirms the inspection and final price before any work. Unknown costs are not treated as zero."}
              </p>
            </section>

            <section className="summary-panel">
              <h2 className="text-lg font-semibold">{te ? "సేవా చిరునామా" : "Service address"}</h2>
              {initialDataLoading ? (
                <div
                  className="mt-4 space-y-3"
                  role="status"
                  aria-busy="true"
                  aria-label={te ? "చిరునామాలు లోడ్ అవుతున్నాయి" : "Loading saved addresses"}
                >
                  <p className="sr-only">
                    {te ? "చిరునామాలు లోడ్ అవుతున్నాయి…" : "Loading saved addresses…"}
                  </p>
                  <div
                    aria-hidden="true"
                    className="h-11 animate-pulse motion-reduce:animate-none rounded-md border bg-muted/40"
                  />
                  <div
                    aria-hidden="true"
                    className="h-24 animate-pulse motion-reduce:animate-none rounded-md border bg-muted/40"
                  />
                  <div
                    aria-hidden="true"
                    className="h-11 animate-pulse motion-reduce:animate-none rounded-md border bg-muted/40"
                  />
                </div>
              ) : (
                <>
                  {addresses.length > 0 && (
                    <div className="form-group mt-4">
                      <label className="form-label" htmlFor="saved-address">
                        {te ? "సేవ్ చేసిన చిరునామాలు" : "Saved addresses"}
                      </label>
                      <select
                        id="saved-address"
                        className="form-input"
                        value={addressId}
                        onChange={(event) => chooseSavedAddress(event.target.value)}
                        disabled={busy}
                      >
                        <option value="">
                          {te ? "చిరునామాను ఎంచుకోండి" : "Choose an address"}
                        </option>
                        {addresses.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label} · {item.locality}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-group mt-4">
                    <label className="form-label" htmlFor="address-label">
                      {te ? "చిరునామా పేరు" : "Address label"}
                    </label>
                    <input
                      id="address-label"
                      className="form-input"
                      maxLength={40}
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <div className="form-group mt-4">
                    <label className="form-label" htmlFor="address-text">
                      {te ? "పూర్తి చిరునామా" : "Full address"}
                    </label>
                    <textarea
                      id="address-text"
                      className="form-input min-h-24"
                      maxLength={500}
                      required
                      value={addressText}
                      onChange={(event) => editServiceAddress(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <div className="form-group mt-4">
                    <label className="form-label" htmlFor="address-locality">
                      {te ? "ప్రాంతం / పట్టణం" : "Locality / town"}
                    </label>
                    <input
                      id="address-locality"
                      className="form-input"
                      maxLength={120}
                      required
                      value={locality}
                      onChange={(event) => editServiceLocality(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3"
                    onClick={useCurrentLocation}
                    disabled={busy || locating}
                    aria-busy={locating}
                  >
                    {locating && (
                      <LoaderCircle
                        aria-hidden="true"
                        className="animate-spin motion-reduce:animate-none"
                      />
                    )}
                    {locating
                      ? te
                        ? "స్థానాన్ని కనుగొంటున్నాం…"
                        : "Finding your location…"
                      : te
                        ? "నా ప్రస్తుత స్థానాన్ని ఉపయోగించండి"
                        : "Use my current location"}
                  </Button>
                  {locating && (
                    <p
                      className="mt-2 text-sm text-muted-foreground"
                      role="status"
                      aria-live="polite"
                    >
                      {te
                        ? "మీ పరికర అనుమతిని వేచి చూస్తున్నాం. మీరు “చిరునామా, స్థానాన్ని సేవ్ చేయండి” ఎంచుకునే వరకు మీ స్థానం సేవ్ కాదు."
                        : "Waiting for your device’s location permission. Your location is not saved unless you choose “Save address and location.”"}
                    </p>
                  )}
                  <p className="mt-3 text-sm">
                    {te
                      ? "అనుమతి ఇవ్వలేకపోతే, మీకు నచ్చిన మ్యాప్ యాప్‌లో చిరునామాకు సరిపోయే పిన్ అక్షాంశం, రేఖాంశాన్ని నమోదు చేయండి."
                      : "If you cannot grant location permission, enter the matching pin's latitude and longitude from a map app of your choice."}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="form-group">
                      <label className="form-label" htmlFor="address-latitude">
                        {te ? "అక్షాంశం" : "Latitude"}
                      </label>
                      <input
                        id="address-latitude"
                        className="form-input"
                        type="number"
                        inputMode="decimal"
                        min={-90}
                        max={90}
                        step="any"
                        value={latitudeInput}
                        onChange={(event) => editCoordinate("latitude", event.target.value)}
                        disabled={busy}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="address-longitude">
                        {te ? "రేఖాంశం" : "Longitude"}
                      </label>
                      <input
                        id="address-longitude"
                        className="form-input"
                        type="number"
                        inputMode="decimal"
                        min={-180}
                        max={180}
                        step="any"
                        value={longitudeInput}
                        onChange={(event) => editCoordinate("longitude", event.target.value)}
                        disabled={busy}
                      />
                    </div>
                  </div>
                  {validCoordinates && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {te ? "స్థానం ఎంచుకోబడింది" : "Location pin set for this service request"}
                    </p>
                  )}
                  {validCoordinates && !locating && (
                    <div className="mt-2">
                      <a
                        className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4"
                        href={googleMapsPinUrl({ lat: latitude!, lng: longitude! })}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {te
                          ? "ఈ పిన్‌ను Google Mapsలో తనిఖీ చేయండి"
                          : "Check this pin in Google Maps"}
                      </a>
                      <p className="text-xs text-muted-foreground">
                        {te
                          ? "ఈ లింక్‌ను ఎంచుకుంటే కొత్త ట్యాబ్‌లో Google Maps తెరుచుకుని, ఎంచుకున్న స్థానం Googleతో పంచబడుతుంది."
                          : "Choosing this link opens Google Maps in a new tab and shares the selected pin with Google."}
                      </p>
                    </div>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {te
                      ? "సేవా పరిధిని తనిఖీ చేయడానికి ఖచ్చితమైన స్థానం అవసరం. కేటాయించిన ప్రదాతకే పూర్తి దిశలు చూపబడతాయి."
                      : "An exact location is needed to check service coverage. Full directions are shown only to an assigned provider."}
                  </p>
                  {locationMessage && (
                    <p role="status" className="mt-2 text-sm">
                      {locationMessage}
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 block"
                    onClick={saveAddress}
                    disabled={
                      busy ||
                      locating ||
                      Boolean(addressId) ||
                      !addressText.trim() ||
                      !locality.trim() ||
                      !validCoordinates
                    }
                  >
                    {savedAddress
                      ? te
                        ? "చిరునామా సేవ్ అయింది"
                        : "Address saved"
                      : te
                        ? "చిరునామా, స్థానాన్ని సేవ్ చేయండి"
                        : "Save address and location"}
                  </Button>
                </>
              )}
            </section>

            <section
              className="summary-panel"
              aria-labelledby="price-preview-title"
              aria-busy={pricePreviewStatus === "loading"}
            >
              <h2 id="price-preview-title" className="text-lg font-semibold">
                {te ? "మీ ప్రాంతంలో సూచనాత్మక ధర" : "Indicative price in your area"}
              </h2>
              {pricePreviewStatus === "loading" && (
                <p
                  className="mt-3 animate-pulse text-sm text-muted-foreground motion-reduce:animate-none"
                  role="status"
                >
                  {te ? "ధరలను తనిఖీ చేస్తున్నాం…" : "Checking current provider prices…"}
                </p>
              )}
              {pricePreviewStatus === "idle" && (
                <p className="mt-3 text-sm text-muted-foreground">
                  {te
                    ? "ప్రాంతపు ధరలను చూడటానికి సేవను ఎంచుకుని, చిరునామాను సేవ్ చేయండి."
                    : "Choose a service and save a service address to see in-area prices."}
                </p>
              )}
              {pricePreviewStatus === "ready" &&
                pricePreview?.available &&
                pricePreview.minTotalPaise !== null &&
                pricePreview.maxTotalPaise !== null && (
                  <>
                    <p className="mt-3 text-2xl font-semibold tabular-nums">
                      {pricePreview.minTotalPaise === pricePreview.maxTotalPaise
                        ? rupees(pricePreview.minTotalPaise, locale)
                        : `${rupees(pricePreview.minTotalPaise, locale)} – ${rupees(pricePreview.maxTotalPaise, locale)}`}
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {te
                        ? "ఇది మీ సేవా ప్రాంతాన్ని కవర్ చేసే ధృవీకరించిన ప్రదాతల ప్రస్తుత ధరల పరిధి మాత్రమే. తుది ధరను ప్రదాత నిర్ధారిస్తారు; పని ప్రారంభానికి ముందు మీ ఆమోదం అవసరం."
                        : "This is an indicative range from verified providers currently covering your saved service address—not a guaranteed quote. The accepting provider confirms the final price, and you approve it before work starts."}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {te
                        ? "భాగాల ధర వేరుగా కోట్ చేయవచ్చు. సేవ పూర్తయ్యాక ప్రదాతకు నగదు చెల్లించాలి; ఆన్‌లైన్ చెల్లింపు లేదు."
                        : "Parts may be quoted separately. Pay the provider in cash after service completion; no online payment is collected."}
                    </p>
                  </>
                )}
              {pricePreviewStatus === "ready" && pricePreview && !pricePreview.available && (
                <p className="mt-3 text-sm text-muted-foreground" role="status">
                  {te
                    ? "ఈ చిరునామా మరియు సేవకు ప్రస్తుతం ధర చూపించలేం. ప్రదాత లభ్యతను అభ్యర్థన సమయంలో మళ్లీ తనిఖీ చేస్తాం."
                    : "No current in-area provider price is available for this service and saved address. Availability will be checked again when you request service."}
                </p>
              )}
              {pricePreviewStatus === "unavailable" && (
                <p className="mt-3 text-sm text-muted-foreground" role="status">
                  {te
                    ? "ధర ప్రివ్యూ తాత్కాలికంగా అందుబాటులో లేదు. అభ్యర్థనకు ముందు ప్రదాత తుది ధరను నిర్ధారించి, మీ ఆమోదం తీసుకుంటారు."
                    : "Price preview is temporarily unavailable. The provider must confirm the final price and get your approval before work begins."}
                </p>
              )}
            </section>

            <section className="summary-panel">
              <h2 className="text-lg font-semibold">
                {te ? "సమయం మరియు పని వివరాలు" : "Timing and job details"}
              </h2>
              <div className="form-group mt-4">
                <label className="form-label" htmlFor="requested-time">
                  {te ? "ఇష్టమైన సమయం (ఐచ్ఛికం)" : "Preferred time (optional)"}
                </label>
                <input
                  id="requested-time"
                  type="datetime-local"
                  className="form-input"
                  value={scheduledAt}
                  onChange={(event) => setScheduledAt(event.target.value)}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {te
                    ? "ఇది అభ్యర్థన మాత్రమే; ధృవీకరించిన సమయం కాదు."
                    : "This is a request only, not a confirmed appointment."}
                </p>
              </div>
              <div className="form-group mt-4">
                <label className="form-label" htmlFor="job-note">
                  {te ? "పని వివరాలు (ఐచ్ఛికం)" : "Describe the issue (optional)"}
                </label>
                <textarea
                  id="job-note"
                  className="form-input min-h-24"
                  maxLength={2000}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    setIdempotencyKey("");
                  }}
                />
              </div>
            </section>
            <Button
              type="submit"
              disabled={busy || locating || !serviceId || !addressId}
              aria-label={busy ? (te ? "అభ్యర్థన పంపుతోంది" : "Request in progress") : undefined}
            >
              {busy && (
                <LoaderCircle
                  aria-hidden="true"
                  className="animate-spin motion-reduce:animate-none"
                />
              )}
              <span aria-hidden={busy || undefined}>
                {busy
                  ? te
                    ? "అభ్యర్థన పంపుతోంది…"
                    : "Sending request…"
                  : te
                    ? "ధృవీకరించిన సేవా ప్రదాతలను వెతకండి"
                    : "Find eligible providers"}
              </span>
            </Button>
          </form>
          <aside className="summary-panel h-fit">
            <h2 className="text-lg font-semibold">
              {te ? "పని పూర్తయ్యాక నగదు" : "Cash on completion"}
            </h2>
            <p className="mt-2">
              {te
                ? "సేవ పూర్తయిన తర్వాత నగదు."
                : "Cash paid directly to the provider after service completion."}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {te
                ? "ఇది ఆన్‌లైన్ చెల్లింపు కాదు. తుది ధరను ముందుగా మీరు అంగీకరించాలి."
                : "No online payment is collected. You must see and accept the final price before work begins."}
            </p>
            <p className="mt-4 text-sm">
              <Link className="underline" to="/terms">
                {te ? "సేవా నిబంధనలు" : "Service terms"}
              </Link>{" "}
              ·{" "}
              <Link className="underline" to="/privacy">
                {te ? "గోప్యత" : "Privacy"}
              </Link>
            </p>
          </aside>
        </div>
      </main>
    </PageShell>
  );
}

export function RealBookingHistory({ detail = false }: { detail?: boolean; mode?: string }) {
  const { locale } = useFixHub24();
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
  const [confirmQuote, setConfirmQuote] = useState(false);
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
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : te
                ? "బుకింగ్‌లను లోడ్ చేయలేకపోయాం."
                : "Could not load bookings.",
          );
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
    } catch (cause) {
      if (currentBookingId.current === requestedId) {
        setError(
          cause instanceof Error
            ? cause.message
            : te
              ? "స్థితిని తాజా చేయలేకపోయాం."
              : "We could not refresh this booking.",
        );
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
      setActionMessage(
        te
          ? "సేవ పూర్తయినట్లు నిర్ధారించబడింది. ఇప్పుడు మీ సమీక్షను ఇవ్వవచ్చు."
          : "Completion confirmed. You can now rate the service.",
      );
      setConfirmComplete(false);
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : te
            ? "పూర్తి నిర్ధారణను సేవ్ చేయలేకపోయాం."
            : "Completion could not be saved. Please retry.",
      );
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
      setActionMessage(
        te ? "ప్రదర్శించిన నగదు ధరను మీరు ఆమోదించారు." : "You approved the displayed cash price.",
      );
      setConfirmQuote(false);
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : te
            ? "ధర ఆమోదాన్ని సేవ్ చేయలేకపోయాం."
            : "Quote approval could not be saved. Please retry.",
      );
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
      setActionMessage(
        te ? "ధన్యవాదాలు. మీ సమీక్ష నమోదు అయింది." : "Thank you. Your rating has been recorded.",
      );
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : te
            ? "సమీక్షను సేవ్ చేయలేకపోయాం."
            : "Your rating could not be saved. Please retry.",
      );
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <PageShell role="customer" functionalPreview authState="signed-in">
      <main id="main" className="wrap pb-10">
        <PageTop title={te ? "నా బుకింగ్‌లు" : "My bookings"} />
        {error && (
          <div role="alert" className="mb-4">
            <Notice error>{error}</Notice>
          </div>
        )}
        {actionError && (
          <div role="alert" className="mb-4">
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
              {refreshing
                ? te
                  ? "తాజా స్థితి…"
                  : "Refreshing status…"
                : te
                  ? "స్థితిని తాజా చేయి"
                  : "Refresh status"}
            </Button>
            {lastUpdated && (
              <p className="mt-2 text-xs text-muted-foreground">
                {te
                  ? `చివరిగా నవీకరించిన సమయం ${new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(lastUpdated)} · ఈ పేజీ తెరిచి ఉన్నప్పుడు స్థితి 30 సెకన్లకు ఒకసారి తనిఖీ అవుతుంది`
                  : `Updated ${new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(lastUpdated)} · status checks every 30 seconds while this page is open`}
              </p>
            )}
          </div>
        )}
        {loading ? (
          <BookingLoadingState detail={detail} locale={locale} />
        ) : detail ? (
          booking ? (
            <article className="summary-panel">
              <h2 className="text-xl font-semibold">{booking.service_name}</h2>
              <p className="mt-2">
                {te ? "స్థితి" : "Status"}: {bookingStatusLabel(booking.status, locale)}
              </p>
              {(booking.status === "requested" || booking.status === "offered") && (
                <Notice warning>
                  {te
                    ? "మీ అభ్యర్థన సేవ్ అయింది. అర్హత గల ప్రదాతలకు సందేశాలు ఆలస్యంగా చేరవచ్చు లేదా చేరకపోవచ్చు; ఒకరు అంగీకరించే వరకు ఎవరూ కేటాయించబడరు. ప్రస్తుత స్థితి కోసం ఈ పేజీని చూడండి."
                    : "Your request is saved. Notifications to eligible providers may be delayed or unavailable; no provider is assigned until one accepts. Check this page for current status."}
                </Notice>
              )}
              <p>
                {booking.address_label} · {booking.locality}
              </p>
              {booking.address_text && <p className="mt-1">{booking.address_text}</p>}
              {booking.business_name && <p>{booking.business_name}</p>}
              <dl className="mt-5 space-y-2">
                <div>
                  <dt className="inline">{te ? "పరిశీలన ఛార్జీ" : "Visit charge"}: </dt>
                  <dd className="inline">{rupees(booking.visit_price_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="inline">{te ? "శ్రమ అంచనా" : "Labour estimate"}: </dt>
                  <dd className="inline">{rupees(booking.labor_estimate_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="inline">{te ? "భాగాలు" : "Parts"}: </dt>
                  <dd className="inline">
                    {booking.parts_estimate_paise === null
                      ? te
                        ? "అవసరమైతే తనిఖీ తర్వాత కోట్"
                        : "Quoted after inspection if needed"
                      : rupees(booking.parts_estimate_paise, locale)}
                  </dd>
                </div>
                <div className="border-t pt-2 font-semibold">
                  <dt className="inline">
                    {te ? "ప్రదర్శించిన మొత్తం అంచనా" : "Displayed estimate"}:{" "}
                  </dt>
                  <dd className="inline">
                    {rupees(
                      booking.visit_price_paise +
                        booking.labor_estimate_paise +
                        (booking.parts_estimate_paise ?? 0),
                      locale,
                    )}
                    {booking.parts_estimate_paise === null && (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        {te ? "· భాగాలు అదనం కావచ్చు" : "· parts may be additional"}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
              <Notice>
                {te
                  ? "ధర అంచనా మాత్రమే; పని ప్రారంభించే ముందు తుది ధరను మీరు అంగీకరించాలి. నగదు చెల్లింపు మాత్రమే."
                  : "Indicative estimate only. Accept the final provider price before work begins. Cash on completion only; no online payment is collected."}
              </Notice>
              {booking.status === "accepted" && !booking.customer_quote_accepted && (
                <section
                  className="mt-5 space-y-3 rounded-xl border p-4"
                  aria-labelledby="quote-approval-title"
                >
                  <h3 id="quote-approval-title" className="font-semibold">
                    {te ? "సేవకు ముందు ధరను ఆమోదించండి" : "Approve the price before work starts"}
                  </h3>
                  <p className="text-sm">
                    {te
                      ? "ఇది ప్రదర్శించిన ధరలకు మీ అంగీకారం. అవసరమైన భాగాల ధర ఇక్కడ లేకపోతే, ఆ పని ముందు వేరే కోట్ ఇచ్చి మీ అనుమతి తీసుకోవాలి."
                      : "This approves the displayed price. If a parts price is not shown above, the provider must quote it separately and get your approval before doing that work."}
                  </p>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={confirmQuote}
                      onChange={(event) => setConfirmQuote(event.target.checked)}
                    />
                    <span>
                      {te
                        ? "ప్రదర్శించిన నగదు ధరను నేను ఆమోదిస్తున్నాను."
                        : "I approve the displayed price for cash payment directly to the provider on completion."}
                    </span>
                  </label>
                  <Button
                    disabled={!confirmQuote || actionBusy}
                    onClick={() => void approveQuote()}
                  >
                    {actionBusy
                      ? te
                        ? "సేవ్ అవుతోంది…"
                        : "Saving…"
                      : te
                        ? "ధరను ఆమోదించు"
                        : "Approve price"}
                  </Button>
                </section>
              )}
              {booking.status === "accepted" && booking.customer_quote_accepted && (
                <Notice>
                  {te
                    ? "మీరు ప్రదర్శించిన నగదు ధరను ఆమోదించారు. భాగాల ధర ఇక్కడ లేకపోతే, ఆ పని ముందు మీ అనుమతి అవసరం."
                    : "You approved the displayed cash price. If a parts price is not shown above, your approval is still required before that work begins."}
                </Notice>
              )}
              {booking.status === "in_progress" && (
                <section
                  className="mt-5 space-y-3 rounded-xl border p-4"
                  aria-labelledby="completion-confirmation-title"
                >
                  <h3 id="completion-confirmation-title" className="font-semibold">
                    {te ? "పని పూర్తయిందా?" : "Has the service been completed?"}
                  </h3>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={confirmComplete}
                      onChange={(event) => setConfirmComplete(event.target.checked)}
                    />
                    <span>
                      {te
                        ? "పని పూర్తయిందని నేను నిర్ధారిస్తున్నాను."
                        : "I confirm that the service work is complete."}
                    </span>
                  </label>
                  <Button
                    disabled={!confirmComplete || actionBusy}
                    onClick={() => void completeBooking()}
                  >
                    {actionBusy
                      ? te
                        ? "సేవ్ అవుతోంది…"
                        : "Saving…"
                      : te
                        ? "పూర్తి నిర్ధారించు"
                        : "Confirm completion"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {te
                      ? "ఇది పని పూర్తి నిర్ధారణ మాత్రమే; చెల్లింపు లేదా పన్ను బిల్లు ధృవీకరణ కాదు."
                      : "This confirms service completion only. It does not verify payment or create a tax invoice."}
                  </p>
                </section>
              )}
              {booking.status === "completed" && booking.customer_rating == null && (
                <section
                  className="mt-5 space-y-3 rounded-xl border p-4"
                  aria-labelledby="rating-title"
                >
                  <h3 id="rating-title" className="font-semibold">
                    {te ? "మీ అనుభవాన్ని రేట్ చేయండి" : "Rate your experience"}
                  </h3>
                  <label className="block text-sm" htmlFor="service-rating">
                    {te ? "రేటింగ్ (1–5)" : "Rating (1–5)"}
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
                    {te ? "వ్యాఖ్య (ఐచ్ఛికం)" : "Comment (optional)"}
                  </label>
                  <textarea
                    id="service-review"
                    className="min-h-24 w-full rounded-md border bg-background p-3"
                    maxLength={1000}
                    value={reviewComment}
                    onChange={(event) => setReviewComment(event.target.value)}
                  />
                  <Button disabled={actionBusy} onClick={() => void submitReview()}>
                    {actionBusy
                      ? te
                        ? "సేవ్ అవుతోంది…"
                        : "Saving…"
                      : te
                        ? "సమీక్ష పంపు"
                        : "Submit rating"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {te
                      ? "ఈ సమీక్ష ప్రస్తుతం మీ ఖాతాలో మాత్రమే కనిపిస్తుంది."
                      : "Your review is stored privately; public display and moderation are not yet available."}
                  </p>
                </section>
              )}
              {booking.customer_rating != null && (
                <div className="mt-5 rounded-xl border p-4">
                  <h3 className="font-semibold">
                    {te ? "మీ సమీక్ష" : "Your review"}: {booking.customer_rating}/5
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
                        {te ? "సేవా రికార్డు" : "Service record"}
                      </h3>
                      <p className="app-muted">
                        {te ? "బుకింగ్ సూచన" : "Booking reference"}: {booking.id}
                      </p>
                    </div>
                    <span className="app-demo-badge">{te ? "రికార్డు" : "RECORD"}</span>
                  </div>
                  <p className="app-muted">
                    {te ? "సేవ" : "Service"}: {booking.service_name}
                  </p>
                  {booking.business_name && (
                    <p className="app-muted">
                      {te ? "సేవా ప్రదాత" : "Provider"}: {booking.business_name}
                    </p>
                  )}
                  <p className="app-muted">
                    {te ? "స్థలం" : "Locality"}: {booking.address_label} · {booking.locality}
                  </p>
                  {booking.created_at && (
                    <p className="app-muted">
                      {te ? "బుకింగ్ తేదీ" : "Booking date"}:{" "}
                      {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
                        new Date(booking.created_at),
                      )}
                    </p>
                  )}
                  <dl className="app-bill-lines">
                    <div>
                      <dt>{te ? "పరిశీలన ఛార్జీ" : "Visit charge"}</dt>
                      <dd>{rupees(booking.visit_price_paise, locale)}</dd>
                    </div>
                    <div>
                      <dt>{te ? "శ్రమ అంచనా" : "Labour estimate"}</dt>
                      <dd>{rupees(booking.labor_estimate_paise, locale)}</dd>
                    </div>
                    <div>
                      <dt>{te ? "భాగాలు" : "Parts"}</dt>
                      <dd>
                        {booking.parts_estimate_paise === null
                          ? te
                            ? "వేరే కోట్ అవసరం"
                            : "Separate quote required"
                          : rupees(booking.parts_estimate_paise, locale)}
                      </dd>
                    </div>
                    <div className="app-bill-total">
                      <dt>{te ? "ప్రదర్శించిన కోట్ మొత్తం" : "Displayed quote total"}</dt>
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
                  <p id="service-record-limit" className="app-note">
                    {te
                      ? "ఇది FixHub24 సేవా రికార్డు మాత్రమే; పన్ను ఇన్వాయిస్ లేదా చెల్లింపు రసీదు కాదు. నగదు చెల్లింపు స్థితి నమోదు చేయలేదు. భాగాల ధర వేరుగా ఉంటే ఇందులో లేదు."
                      : "This is a FixHub24 service record only—not a tax invoice or payment receipt. Cash payment status is not recorded. Any separately quoted parts are not included."}
                  </p>
                  <div className="app-bill-actions">
                    {recordFile && (
                      <Button asChild variant="outline" className="app-cta">
                        <a href={recordFile.href} download={recordFile.filename}>
                          {te
                            ? "సేవా రికార్డు డౌన్‌లోడ్ చేయండి (.txt)"
                            : "Download service record (.txt)"}
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="app-cta"
                      onClick={() => window.print()}
                    >
                      {te ? "ప్రింట్ / PDFగా సేవ్ చేయి" : "Print / save as PDF"}
                    </Button>
                    <p className="app-small">
                      {te
                        ? "బ్రౌజర్ ప్రింట్ డైలాగ్‌లో PDFగా సేవ్ చేయండి ఎంచుకోండి."
                        : "Choose “Save as PDF” in your browser’s print dialog to download a copy."}
                    </p>
                  </div>
                </section>
              )}
              <div className="mt-4 flex gap-3">
                <Button asChild variant="outline">
                  <Link to="/contact">{te ? "మద్దతును సంప్రదించండి" : "Contact support"}</Link>
                </Button>
                <Button asChild>
                  <Link to="/customer/book/new">
                    {te ? "మరొక సేవను అభ్యర్థించండి" : "Request another service"}
                  </Link>
                </Button>
              </div>
            </article>
          ) : (
            <Notice>{te ? "ఈ బుకింగ్ దొరకలేదు." : "This booking was not found."}</Notice>
          )
        ) : (
          <>
            <Button asChild className="mb-5">
              <Link to="/customer/book/new">
                {te ? "కొత్త సేవను అభ్యర్థించండి" : "Request a service"}
              </Link>
            </Button>
            {items.length === 0 ? (
              <Notice>{te ? "ఇంకా బుకింగ్‌లు లేవు." : "No bookings yet."}</Notice>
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
                      {te
                        ? "భాగాలు అవసరమైతే అదనం; నగదు"
                        : "Parts quoted separately if needed · Cash"}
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
