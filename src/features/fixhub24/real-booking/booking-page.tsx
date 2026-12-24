import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiRequest } from "../api-client";
import { useFixHub24 } from "../context";
import { Notice, PageShell, PageTop } from "../shared";
import { googleMapsPinUrl } from "../map-adapter";
import { bookingText, errorMessage, rupees } from "./helpers";
import type { Address, PricePreview, Service } from "./types";

export function RealBookingPage() {
  const { locale, t, draft } = useFixHub24();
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
  // Latest selection, read by the locale reload below so switching language
  // never resets the chosen service/address or discards address edits.
  const selectionRef = useRef({ serviceId: "", addressId: "", addressEdited: false });
  const [slotError, setSlotError] = useState("");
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
  // "Now" captured once per mount for slot/min rendering (submit rechecks
  // against the live clock via scheduledValidAtSubmit below).
  const [mountedAt] = useState(() => Date.now());
  const scheduledInstant = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
  const scheduledValid =
    !scheduledAt ||
    (Number.isFinite(scheduledInstant) && scheduledInstant >= mountedAt + 10 * 60_000);
  const pricePreviewKey =
    serviceId && addressId
      ? `${serviceId}|${addressId}|${scheduledAt && scheduledValid ? scheduledAt : ""}`
      : "";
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
    selectionRef.current.serviceId = serviceId;
    selectionRef.current.addressId = addressId;
  }, [serviceId, addressId, scheduledAt, scheduledValid, pricePreviewKey]);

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
        // Preserve, in order: the service already chosen on this page
        // (locale switch), the category chosen on a service page (draft),
        // then the first service. Never silently swap the user's choice.
        const keptService = serviceResult.items.find(
          (item) => item.id === selectionRef.current.serviceId,
        );
        const draftCategory = draft.service === "appliances" ? "appliance" : draft.service;
        const draftService = serviceResult.items.find(
          (item) => item.category === draftCategory || item.category === draft.service,
        );
        setServiceId(keptService?.id ?? draftService?.id ?? serviceResult.items[0]?.id ?? "");
        const keptAddress = addressResult.items.find(
          (item) => item.id === selectionRef.current.addressId,
        );
        const firstAddress = keptAddress ?? addressResult.items[0];
        if (selectionRef.current.addressEdited && !keptAddress) {
          // Unsaved new-address edits survive a locale switch untouched.
        } else {
        setAddressId(firstAddress?.id ?? "");
        }
        if (firstAddress && !selectionRef.current.addressEdited) {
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
      .catch(() => {
        if (active)
          setError(
            bookingText("bookingCouldNotLoadServicesAndSavedAddresses", te ? "te-IN" : "en-IN"),
          );
      })
      .finally(() => {
        if (active) setInitialDataLoadedFor(te);
      });
    return () => {
      active = false;
    };
  }, [te, draft.service]);

  useEffect(() => {
    if (!serviceId || !addressId) return;
    let active = true;
    const key = pricePreviewKey;
    const params = new URLSearchParams({ serviceId, addressId });
    if (scheduledAt && scheduledValid)
      params.set("scheduledAt", new Date(scheduledAt).toISOString());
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
  }, [serviceId, addressId, scheduledAt, scheduledValid, pricePreviewKey]);

  function useCurrentLocation() {
    const requestId = ++locationRequestRef.current;
    setLocationMessage("");
    if (!navigator.geolocation) {
      setLocating(false);
      setLocationMessage(t("bookingLocationIsNotAvailableInThisBrowser"));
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
        setLocationMessage(t("bookingYourChosenLocationWasAddedToThis"));
      },
      () => {
        if (requestId !== locationRequestRef.current) return;
        setLocating(false);
        setLocationMessage(t("bookingLocationPermissionWasNotGrantedEnterThe"));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  }

  function cancelLocationRequest() {
    locationRequestRef.current += 1;
    setLocating(false);
  }

  function editServiceAddress(value: string) {
    selectionRef.current.addressEdited = true;
    cancelLocationRequest();
    setAddressText(value);
    setAddressId("");
    setSavedAddress(false);
    setLatitude(null);
    setLongitude(null);
    setLatitudeInput("");
    setLongitudeInput("");
    setIdempotencyKey("");
    setLocationMessage(t("bookingAddressChangedShareItsLocationAgainSo"));
  }

  function editServiceLocality(value: string) {
    selectionRef.current.addressEdited = true;
    cancelLocationRequest();
    setLocality(value);
    setAddressId("");
    setSavedAddress(false);
    setLatitude(null);
    setLongitude(null);
    setLatitudeInput("");
    setLongitudeInput("");
    setIdempotencyKey("");
    setLocationMessage(t("bookingLocalityChangedShareItsLocationAgainSo"));
  }

  function editCoordinate(axis: "latitude" | "longitude", value: string) {
    selectionRef.current.addressEdited = true;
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
    setLocationMessage(t("bookingCheckThatTheMapPinMatchesThe"));
  }

  function chooseSavedAddress(id: string) {
    selectionRef.current.addressEdited = id === "";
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

  async function createBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locating) return;
    setError("");
    if (
      scheduledAt &&
      (!Number.isFinite(scheduledInstant) || scheduledInstant < Date.now() + 10 * 60_000)
    ) {
      setSlotError(t("slotPastError"));
      return;
    }
    setSlotError("");
    const chosenAddress = addresses.find((item) => item.id === addressId);
    const needsNewAddress =
      !chosenAddress || chosenAddress.latitude === null || chosenAddress.longitude === null;
    if (needsNewAddress && (!addressText.trim() || !locality.trim() || !validCoordinates)) {
      setError(t("bookingShareLocationExplicitlyWhenSavingTheAddress"));
      return;
    }
    setBusy(true);
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      // Ride-app rule: one tap books. A new address is saved automatically
      // as part of booking — never a separate "save" step for the user.
      let effectiveAddressId = addressId;
      if (needsNewAddress) {
        const saved = await apiRequest<{ item: Address }>("/api/v1/customer/addresses", {
          method: "POST",
          body: JSON.stringify({
            label,
            address: addressText,
            locality,
            latitude,
            longitude,
          }),
        });
        effectiveAddressId = saved.item.id;
        setAddresses((current) => [saved.item, ...current]);
        setAddressId(saved.item.id);
        setSavedAddress(true);
      }
      const result = await apiRequest<{ booking: { id: string } }>("/api/v1/customer/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({
          serviceId,
          addressId: effectiveAddressId,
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
          t("bookingTheBookingRequestCouldNotBeCompleted"),
          t("bookingNoVerifiedServiceProviderIsCurrentlyAvailable"),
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
          title={t("bookingRequestAHomeService")}
          desc={t("bookingOnlyVerifiedProvidersAcceptingWorkInYour")}
        />
        {error && (
          <div className="mb-5">
            <Notice error>{error}</Notice>
          </div>
        )}
        {busy && (
          <p className="mb-4 text-sm text-muted-foreground" role="status" aria-live="polite">
            {t("bookingSendingYourRequestPleaseWait")}
          </p>
        )}
        <div className="content-grid">
          <form className="space-y-5" onSubmit={createBooking} aria-busy={busy}>
            <ol className="booking-steps" role="list" aria-label={t("bookingRequestAHomeService")}>
              <li aria-current={serviceId ? undefined : "step"}>{t("bookingStepService")}</li>
              <li aria-current={serviceId && !addressId ? "step" : undefined}>
                {t("bookingStepAddress")}
              </li>
              <li aria-current={serviceId && addressId ? "step" : undefined}>
                {t("bookingStepConfirm")}
              </li>
            </ol>
            <section className="summary-panel">
              <h2 className="text-lg font-semibold">{t("chooseService")}</h2>
              {initialDataLoading ? (
                <div
                  className="mt-4"
                  role="status"
                  aria-busy="true"
                  aria-label={t("bookingLoadingServices")}
                >
                  <p className="sr-only">{t("bookingLoadingServices128C")}</p>
                  <div
                    aria-hidden="true"
                    className="skeleton h-11 rounded-lg border border-border"
                  />
                </div>
              ) : (
                <fieldset className="mt-4">
                  <legend className="form-label">{t("serviceLabel")}</legend>
                  {/* Native radios inside the fieldset/legend already form one
                      named group; a nested radiogroup repeats the legend. */}
                  <div className="choice-grid">
                    {services.map((service) => (
                      <label key={service.id} className="choice-card">
                        <input
                          type="radio"
                          name="live-service"
                          value={service.id}
                          required
                          checked={serviceId === service.id}
                          onChange={() => {
                            setServiceId(service.id);
                            setIdempotencyKey("");
                          }}
                        />
                        <span>{service.name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <p className="text-sm text-muted-foreground">
                {t("bookingAProviderConfirmsTheInspectionAndFinal")}
              </p>
            </section>

            <section className="summary-panel">
              <h2 className="text-lg font-semibold">{t("bookingServiceAddress")}</h2>
              {savedAddress && addressId && (
                <p className="mt-1 text-sm text-muted-foreground">{t("bookingAddressSaved")}</p>
              )}
              {initialDataLoading ? (
                <div
                  className="mt-4 space-y-3"
                  role="status"
                  aria-busy="true"
                  aria-label={t("bookingLoadingSavedAddresses")}
                >
                  <p className="sr-only">{t("bookingLoadingSavedAddresses20BC")}</p>
                  <div
                    aria-hidden="true"
                    className="skeleton h-11 rounded-lg border border-border"
                  />
                  <div
                    aria-hidden="true"
                    className="skeleton h-24 rounded-lg border border-border"
                  />
                  <div
                    aria-hidden="true"
                    className="skeleton h-11 rounded-lg border border-border"
                  />
                </div>
              ) : (
                <>
                  {addresses.length > 0 && (
                    <fieldset className="mt-4">
                      <legend className="form-label">{t("bookingSavedAddresses")}</legend>
                    <div className="choice-grid">
                        {addresses.map((item) => (
                          <label key={item.id} className="choice-card">
                            <input
                              type="radio"
                              name="saved-address"
                              value={item.id}
                              checked={addressId === item.id}
                              disabled={busy}
                              onChange={() => chooseSavedAddress(item.id)}
                            />
                            <span>
                              {item.label} · {item.locality}
                            </span>
                          </label>
                        ))}
                      </div>
                      {addressId && (
                        <Button
                          type="button"
                          variant="outline"
                          className="mt-3 min-h-12"
                          disabled={busy}
                          onClick={() => chooseSavedAddress("")}
                        >
                          {t("bookingAddNewAddress")}
                        </Button>
                      )}
                    </fieldset>
                  )}
                  {!addressId && (
                    <>
                  <div className="form-group mt-4">
                    <label className="form-label" htmlFor="address-label">
                      {t("bookingAddressLabel")}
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
                      {t("addressTextField")}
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
                      {t("bookingLocalityTown")}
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
                          ? t("bookingFindingYourLocation")
                          : t("bookingUseMyCurrentLocation")}
                  </Button>
                  {locating && (
                    <p
                      className="mt-2 text-sm text-muted-foreground"
                      role="status"
                      aria-live="polite"
                    >
                      {t("bookingWaitingForYourDeviceSLocationPermission")}
                    </p>
                  )}
                  <details className="mt-3">
                    <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
                      {t("bookingExactPinOptional")}
                    </summary>
                    <p className="text-sm">
                      {t("bookingIfYouCannotGrantLocationPermissionEnter")}
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="form-group">
                      <label className="form-label" htmlFor="address-latitude">
                        {t("bookingLatitude")}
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
                        {t("bookingLongitude")}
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
                  </details>
                  {validCoordinates && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("bookingLocationPinSetForThisServiceRequest")}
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
                        {t("bookingCheckThisPinInGoogleMaps")}
                        <span className="sr-only"> ({t("opensInNewTab")})</span>
                      </a>
                      <p className="text-xs text-muted-foreground">
                        {t("bookingChoosingThisLinkOpensGoogleMapsIn")}
                      </p>
                    </div>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("bookingAnExactLocationIsNeededToCheck")}
                  </p>
                  {locationMessage && (
                    <p role="status" className="mt-2 text-sm">
                      {locationMessage}
                    </p>
                  )}
                    </>
                  )}
                </>
              )}
            </section>

            <section
              className="summary-panel"
              aria-labelledby="price-preview-title"
              aria-busy={pricePreviewStatus === "loading"}
            >
              <h2 id="price-preview-title" className="text-lg font-semibold">
                {t("bookingIndicativePriceInYourArea")}
              </h2>
              {pricePreviewStatus === "loading" && (
                <p
                  className="mt-3 text-sm text-muted-foreground"
                  role="status"
                >
                  {t("bookingCheckingCurrentProviderPrices")}
                </p>
              )}
              {pricePreviewStatus === "idle" && (
                <p className="mt-3 text-sm text-muted-foreground">
                  {t("bookingChooseAServiceAndSaveAService")}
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
                      {t("bookingThisIsAnIndicativeRangeFromVerified")}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("bookingPartsMayBeQuotedSeparatelyPayThe")}
                    </p>
                  </>
                )}
              {pricePreviewStatus === "ready" && pricePreview && !pricePreview.available && (
                <p className="mt-3 text-sm text-muted-foreground" role="status">
                  {t("bookingNoCurrentInAreaProviderPriceIs")}
                </p>
              )}
              {pricePreviewStatus === "unavailable" && (
                <p className="mt-3 text-sm text-muted-foreground" role="status">
                  {t("bookingPricePreviewIsTemporarilyUnavailableTheProvider")}
                </p>
              )}
            </section>

            <section className="summary-panel">
              <details>
                <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold">
                  {t("bookingOptionalDetails")}
                </summary>
              <div className="form-group mt-4">
                <span className="form-label">{t("slotChoose")}</span>
                  <div
                    className="mt-2 flex flex-wrap gap-2"
                    role="group"
                    aria-label={t("slotChoose")}
                  >
                    {(
                      [
                    ["slotAsap", 0, null],
                    ["slotTodayEvening", 0, 17],
                    ["slotTomorrowMorning", 1, 9],
                    ["slotTomorrowEvening", 1, 17],
                      ] as const
                    ).map(([key, addDays, hour]) => {
                      const slotDate = new Date();
                      if (hour !== null) {
                        slotDate.setDate(slotDate.getDate() + addDays);
                        slotDate.setHours(hour, 0, 0, 0);
                      }
                        const pad = (n: number) => String(n).padStart(2, "0");
                      const slotValue =
                        hour === null
                          ? ""
                          : `${slotDate.getFullYear()}-${pad(slotDate.getMonth() + 1)}-${pad(slotDate.getDate())}T${pad(slotDate.getHours())}:00`;
                      // A window already past (e.g. "today evening" at 18:00)
                      // cannot be picked; the API requires 10+ minutes ahead.
                      const slotPast =
                        hour !== null && slotDate.getTime() < mountedAt + 10 * 60_000;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={slotPast}
                          aria-pressed={scheduledAt === slotValue}
                          className="min-h-11 rounded-full border px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45 aria-pressed:border-foreground aria-pressed:bg-muted"
                          onClick={() => {
                            setScheduledAt(slotValue);
                            setSlotError("");
                            setIdempotencyKey("");
                          }}
                        >
                          {t(key)}
                        </button>
                      );
                    })}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{t("slotClarity")}</p>
                <label className="form-label mt-4" htmlFor="requested-time">
                  {t("bookingPreferredTimeOptional")}
                </label>
                <input
                  id="requested-time"
                  type="datetime-local"
                  className="form-input"
                  value={scheduledAt}
                    min={(() => {
                      const d = new Date(mountedAt + 10 * 60_000);
                      const pad = (n: number) => String(n).padStart(2, "0");
                      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                    })()}
                    aria-invalid={slotError ? true : undefined}
                    aria-describedby={
                      slotError ? "requested-time-hint requested-time-error" : "requested-time-hint"
                    }
                    onChange={(event) => {
                      setScheduledAt(event.target.value);
                      // Validate immediately: native min would block
                      // submit before our error could show.
                      const instant = event.target.value
                        ? new Date(event.target.value).getTime()
                        : NaN;
                      setSlotError(
                        event.target.value &&
                          (!Number.isFinite(instant) || instant < Date.now() + 10 * 60_000)
                          ? t("slotPastError")
                          : "",
                      );
                      setIdempotencyKey("");
                    }}
                />
                  <p id="requested-time-hint" className="mt-1 text-xs text-muted-foreground">
                  {t("bookingThisIsARequestOnlyNotA")}
                </p>
                  {slotError && (
                    <p
                      id="requested-time-error"
                      role="alert"
                      className="mt-1 text-sm text-destructive"
                    >
                      {slotError}
                    </p>
                  )}
              </div>
              <div className="form-group mt-4">
                <label className="form-label" htmlFor="job-note">
                  {t("bookingDescribeTheIssueOptional")}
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
              </details>
            </section>
            <div className="booking-cta-bar">
              <div className="booking-cta-price" aria-live="polite" aria-atomic="true">
                {pricePreviewStatus === "ready" &&
                pricePreview?.available &&
                pricePreview.minTotalPaise !== null &&
                pricePreview.maxTotalPaise !== null ? (
                  <strong className="tabular-nums">
                    {pricePreview.minTotalPaise === pricePreview.maxTotalPaise
                      ? rupees(pricePreview.minTotalPaise, locale)
                      : `${rupees(pricePreview.minTotalPaise, locale)} – ${rupees(pricePreview.maxTotalPaise, locale)}`}
                  </strong>
                ) : (
                  <strong>{t("bookingIndicativePriceInYourArea")}</strong>
                )}
                <span>{t("bookingPayCashAfterWork")}</span>
              </div>
            <Button
              type="submit"
              className="booking-cta-button"
              disabled={
                busy ||
                locating ||
                !serviceId ||
                (!addressId && (!addressText.trim() || !locality.trim() || !validCoordinates))
              }
              aria-label={busy ? t("bookingRequestInProgress") : undefined}
            >
              {busy && (
                <LoaderCircle
                  aria-hidden="true"
                  className="animate-spin motion-reduce:animate-none"
                />
              )}
              <span aria-hidden={busy || undefined}>
                {busy ? t("bookingSendingRequest") : t("bookingBookNow")}
              </span>
            </Button>
            </div>
          </form>
          <aside className="summary-panel h-fit" aria-label={t("bookingCashOnCompletion")}>
            <h2 className="text-lg font-semibold">{t("bookingCashOnCompletion")}</h2>
            <p className="mt-2">{t("bookingCashPaidDirectlyToTheProviderAfter")}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("bookingNoOnlinePaymentIsCollectedYouMust")}
            </p>
            <p className="mt-4 text-sm">
              <Link className="underline" to="/terms">
                {t("bookingServiceTerms")}
              </Link>{" "}
              ·{" "}
              <Link className="underline" to="/privacy">
                {t("bookingPrivacy")}
              </Link>
            </p>
          </aside>
        </div>
      </main>
    </PageShell>
  );
}
