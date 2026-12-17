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
  const { locale, t } = useFixHub24();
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
              : bookingText("bookingCouldNotLoadServicesAndSavedAddresses", te ? "te-IN" : "en-IN"),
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
      setError(t("bookingEnterAValidLatitudeAndLongitudeBefore"));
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
      setError(cause instanceof Error ? cause.message : t("bookingTheAddressCouldNotBeSaved"));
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
      setError(t("bookingShareLocationExplicitlyWhenSavingTheAddress"));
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
          <div role="alert" className="mb-5">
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
                    className="h-11 animate-pulse motion-reduce:animate-none rounded-md border bg-muted/40"
                  />
                </div>
              ) : (
                <div className="form-group mt-4">
                  <label className="form-label" htmlFor="live-service">
                    {t("serviceLabel")}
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
                    <option value="">{t("bookingSelectAService")}</option>
                    {services.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {t("bookingAProviderConfirmsTheInspectionAndFinal")}
              </p>
            </section>

            <section className="summary-panel">
              <h2 className="text-lg font-semibold">{t("bookingServiceAddress")}</h2>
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
                        {t("bookingSavedAddresses")}
                      </label>
                      <select
                        id="saved-address"
                        className="form-input"
                        value={addressId}
                        onChange={(event) => chooseSavedAddress(event.target.value)}
                        disabled={busy}
                      >
                        <option value="">{t("bookingChooseAnAddress")}</option>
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
                    {locating ? t("bookingFindingYourLocation") : t("bookingUseMyCurrentLocation")}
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
                  <p className="mt-3 text-sm">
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
                    {savedAddress ? t("bookingAddressSaved") : t("bookingSaveAddressAndLocation")}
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
                {t("bookingIndicativePriceInYourArea")}
              </h2>
              {pricePreviewStatus === "loading" && (
                <p
                  className="mt-3 animate-pulse text-sm text-muted-foreground motion-reduce:animate-none"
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
              <h2 className="text-lg font-semibold">{t("bookingTimingAndJobDetails")}</h2>
              <div className="form-group mt-4">
                <label className="form-label" htmlFor="requested-time">
                  {t("bookingPreferredTimeOptional")}
                </label>
                <input
                  id="requested-time"
                  type="datetime-local"
                  className="form-input"
                  value={scheduledAt}
                  onChange={(event) => setScheduledAt(event.target.value)}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("bookingThisIsARequestOnlyNotA")}
                </p>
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
            </section>
            <Button
              type="submit"
              disabled={busy || locating || !serviceId || !addressId}
              aria-label={busy ? t("bookingRequestInProgress") : undefined}
            >
              {busy && (
                <LoaderCircle
                  aria-hidden="true"
                  className="animate-spin motion-reduce:animate-none"
                />
              )}
              <span aria-hidden={busy || undefined}>
                {busy ? t("bookingSendingRequest") : t("bookingFindEligibleProviders")}
              </span>
            </Button>
          </form>
          <aside className="summary-panel h-fit">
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
