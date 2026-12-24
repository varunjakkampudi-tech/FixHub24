import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import { Notice, PageTop } from "./shared";
import {
  ActionStatus,
  CategoryCheckboxes,
  CountCards,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Pagination,
  asRecord,
  categoryLabel,
  errorText,
  field,
  isNotFound,
  itemsOf,
  money,
  totalOf,
  useLoad,
  type ApiRecord,
} from "./real-shared";

const PAGE_LIMIT = 20;

function useAction() {
  const { t } = useFixHub24();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await action();
      setMessage(success);
      return true;
    } catch (cause) {
      setError(errorText(cause, t));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { message, error, busy, run, setMessage, setError };
}

/* ---------------- Merchant application / onboarding ---------------- */

export function MerchantApplicationForm() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(() =>
    apiRequest<unknown>("/api/v1/merchant-application"),
  );
  const application = asRecord(asRecord(data).application);
  const hasApplication = Boolean(field(application, "id"));
  const status = field(application, "status");
  const [businessName, setBusinessName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [locality, setLocality] = useState("");
  const [radius, setRadius] = useState("5");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const action = useAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const payload: Record<string, unknown> = {
      businessName: businessName.trim(),
      serviceCategories: categories,
      locality: locality.trim(),
      serviceRadiusKm: Number(radius),
    };
    if (contactPhone.trim()) payload.contactPhone = contactPhone.trim();
    if (latitude.trim() && longitude.trim()) {
      payload.latitude = Number(latitude);
      payload.longitude = Number(longitude);
    }
    const ok = await action.run(
      () =>
        apiRequest("/api/v1/merchant-application", {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      t("applicationSubmitted"),
    );
    if (ok) reload();
  }

  async function withdraw() {
    const ok = await action.run(
      () =>
        apiRequest("/api/v1/merchant-application/withdraw", {
          method: "POST",
          body: JSON.stringify({}),
        }),
      t("applicationWithdrawn"),
    );
    setConfirmWithdraw(false);
    if (ok) reload();
  }

  return (
    <section className="space-y-5">
      <PageTop title={t("applyTitle")} desc={t("applyDesc")} />
      <ActionStatus message={action.message} error={action.error} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          {hasApplication && (
            <div className="space-y-3 rounded-xl border p-4" role="status">
              <h2 className="text-lg font-semibold">{t("applicationStatusTitle")}</h2>
              <p>
                {field(application, "business_name", "businessName")} ·{" "}
                <span className="status" data-status={status}>
                  {status}
                </span>
              </p>
              {field(application, "review_note", "reviewNote") && (
                <p className="text-sm">{field(application, "review_note", "reviewNote")}</p>
              )}
              {status === "pending" &&
                (confirmWithdraw ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={action.busy}
                    onClick={() => void withdraw()}
                  >
                    {action.busy ? t("savingData") : t("confirmWithdraw")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={action.busy}
                    onClick={() => setConfirmWithdraw(true)}
                  >
                    {t("withdrawApplication")}
                  </Button>
                ))}
            </div>
          )}
          {status !== "pending" && status !== "approved" && (
            <form
              onSubmit={submit}
              className="max-w-2xl space-y-4 rounded-xl border p-4"
              aria-busy={action.busy}
            >
              <Field label={t("businessName")}>
                <input
                  className="form-input"
                  required
                  minLength={2}
                  maxLength={120}
                  autoComplete="organization"
                  value={businessName}
                  onChange={(event) => setBusinessName(event.target.value)}
                />
              </Field>
              <Field label={t("contactPhone")}>
                <input
                  className="form-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  pattern="\+[1-9][0-9]{7,14}"
                  maxLength={16}
                  placeholder="+91 XXXXX XXXXX"
                  value={contactPhone}
                  onChange={(event) => setContactPhone(event.target.value)}
                />
              </Field>
              <CategoryCheckboxes value={categories} onChange={setCategories} />
              <Field label={t("localityField")}>
                <input
                  className="form-input"
                  required
                  minLength={2}
                  maxLength={120}
                  value={locality}
                  onChange={(event) => setLocality(event.target.value)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t("serviceRadiusField")}>
                  <input
                    className="form-input"
                    type="number"
                    min="0.5"
                    max="100"
                    step="0.5"
                    required
                    value={radius}
                    onChange={(event) => setRadius(event.target.value)}
                  />
                </Field>
                <Field label={t("latitudeField")}>
                  <input
                    className="form-input"
                    type="number"
                    min="-90"
                    max="90"
                    step="any"
                    value={latitude}
                    onChange={(event) => setLatitude(event.target.value)}
                  />
                </Field>
                <Field label={t("longitudeField")}>
                  <input
                    className="form-input"
                    type="number"
                    min="-180"
                    max="180"
                    step="any"
                    value={longitude}
                    onChange={(event) => setLongitude(event.target.value)}
                  />
                </Field>
              </div>
              <Button type="submit" disabled={action.busy || !categories.length}>
                {action.busy ? t("savingData") : t("submitApplication")}
              </Button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

/* ---------------- Merchant profile / settings / verification ---------------- */

type MerchantProfileData = { profile: ApiRecord; services: ApiRecord[] };

async function loadMerchantProfile(): Promise<MerchantProfileData> {
  const result = asRecord(await apiRequest<unknown>("/api/v1/merchant/profile"));
  return {
    profile: asRecord(result.profile ?? result),
    services: itemsOf(result, "services"),
  };
}

type MerchantProfileDraft = {
  businessName: string;
  publicPhone: string;
  radius: string;
  latitude: string;
  longitude: string;
};

export function MerchantProfileForm() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(loadMerchantProfile);
  // Edits are tagged with the payload they were made against; a fresh
  // payload (initial load or reload) re-seeds the form by derivation.
  const [edit, setEdit] = useState<{
    source: MerchantProfileData;
    draft: MerchantProfileDraft;
  } | null>(null);
  const seeded: MerchantProfileDraft = data
    ? {
        businessName: field(data.profile, "business_name", "businessName"),
        publicPhone: field(data.profile, "public_phone", "publicPhone"),
        radius: field(data.profile, "service_radius_km", "serviceRadiusKm"),
        latitude: field(data.profile, "latitude"),
        longitude: field(data.profile, "longitude"),
      }
    : { businessName: "", publicPhone: "", radius: "", latitude: "", longitude: "" };
  const draft = data && edit?.source === data ? edit.draft : seeded;
  const { businessName, publicPhone, radius, latitude, longitude } = draft;
  const updateDraft = (patch: Partial<MerchantProfileDraft>) => {
    if (data) setEdit({ source: data, draft: { ...draft, ...patch } });
  };
  const setBusinessName = (value: string) => updateDraft({ businessName: value });
  const setPublicPhone = (value: string) => updateDraft({ publicPhone: value });
  const setRadius = (value: string) => updateDraft({ radius: value });
  const setLatitude = (value: string) => updateDraft({ latitude: value });
  const setLongitude = (value: string) => updateDraft({ longitude: value });
  const action = useAction();

  async function save(event: FormEvent) {
    event.preventDefault();
    const payload: Record<string, unknown> = {
      businessName: businessName.trim(),
      publicPhone: publicPhone.trim() || null,
      serviceRadiusKm: Number(radius),
    };
    if (latitude.trim() && longitude.trim()) {
      payload.latitude = Number(latitude);
      payload.longitude = Number(longitude);
    }
    const ok = await action.run(
      () =>
        apiRequest("/api/v1/merchant/profile", {
          method: "PATCH",
          body: JSON.stringify(payload),
        }),
      t("profileSaved"),
    );
    if (ok) reload();
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <form onSubmit={save} className="max-w-2xl space-y-4" aria-busy={action.busy}>
      <ActionStatus message={action.message} error={action.error} />
      <Field label={t("businessName")}>
        <input
          className="form-input"
          required
          minLength={2}
          maxLength={120}
          value={businessName}
          onChange={(event) => setBusinessName(event.target.value)}
        />
      </Field>
      <Field label={t("publicPhone")}>
        <input
          className="form-input"
          type="tel"
          inputMode="tel"
          pattern="\+[1-9][0-9]{7,14}"
          maxLength={16}
          placeholder="+91 XXXXX XXXXX"
          value={publicPhone}
          onChange={(event) => setPublicPhone(event.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("serviceRadiusField")}>
          <input
            className="form-input"
            type="number"
            min="0.5"
            max="100"
            step="0.5"
            required
            value={radius}
            onChange={(event) => setRadius(event.target.value)}
          />
        </Field>
        <Field label={t("latitudeField")}>
          <input
            className="form-input"
            type="number"
            min="-90"
            max="90"
            step="any"
            value={latitude}
            onChange={(event) => setLatitude(event.target.value)}
          />
        </Field>
        <Field label={t("longitudeField")}>
          <input
            className="form-input"
            type="number"
            min="-180"
            max="180"
            step="any"
            value={longitude}
            onChange={(event) => setLongitude(event.target.value)}
          />
        </Field>
      </div>
      <Button type="submit" disabled={action.busy}>
        {action.busy ? t("savingData") : t("saveProfile")}
      </Button>
    </form>
  );
}

export function MerchantVerificationStatus() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(loadMerchantProfile);
  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const verification = field(data?.profile ?? {}, "verification_status", "verificationStatus");
  const accepting = data?.profile.accepting_jobs ?? data?.profile.acceptingJobs;
  return (
    <section className="space-y-4">
      <PageTop title={t("verificationStatusTitle")} />
      <div className="space-y-2 rounded-xl border p-4" role="status">
        <p>
          {field(data?.profile ?? {}, "business_name", "businessName")} ·{" "}
          <span className="status" data-status={verification || "pending"}>
            {verification || t("pending")}
          </span>
        </p>
        <p className="text-sm">
          {t("acceptingJobs")}: {accepting === true ? t("activeLabel") : t("inactiveLabel")} ·{" "}
          {t("yourServices")}: {data?.services.length ?? 0}
        </p>
      </div>
      {verification !== "verified" && <Notice warning>{t("notVerifiedDesc")}</Notice>}
    </section>
  );
}

/* ---------------- Availability toggle ---------------- */

export function MerchantAvailability() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(loadMerchantProfile);
  const action = useAction();
  const accepting = data?.profile.accepting_jobs === true || data?.profile.acceptingJobs === true;

  async function toggle(next: boolean) {
    const ok = await action.run(async () => {
      try {
        await apiRequest("/api/v1/merchant/availability", {
          method: "PATCH",
          body: JSON.stringify({ accepting: next }),
        });
      } catch (cause) {
        // Older API without the availability endpoint: the profile endpoint
        // carries the same flag with the same readiness checks.
        if (!isNotFound(cause)) throw cause;
        await apiRequest("/api/v1/merchant/profile", {
          method: "PATCH",
          body: JSON.stringify({ acceptingJobs: next }),
        });
      }
    }, t("availabilitySaved"));
    if (ok) reload();
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <section className="space-y-4">
      <PageTop title={t("availability")} desc={t("acceptingJobsDesc")} />
      <ActionStatus message={action.message} error={action.error} />
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="size-5"
          checked={accepting}
          disabled={action.busy}
          onChange={(event) => void toggle(event.target.checked)}
        />
        {t("acceptingJobs")} · {accepting ? t("activeLabel") : t("inactiveLabel")}
      </label>
      {action.busy && (
        <p role="status" aria-live="polite">
          {t("savingData")}
        </p>
      )}
    </section>
  );
}

/* ---------------- Services + pricing ---------------- */

export function MerchantServicesPricing() {
  const { t, locale } = useFixHub24();
  const { data, loading, error, reload } = useLoad(async () => {
    const [catalog, profile] = await Promise.all([
      apiRequest<unknown>("/api/v1/services?limit=100&offset=0"),
      loadMerchantProfile(),
    ]);
    let priced = profile.services;
    try {
      const own = await apiRequest<unknown>("/api/v1/merchant/services");
      const ownItems = itemsOf(own, "services");
      if (ownItems.length) priced = ownItems;
    } catch (cause) {
      if (!isNotFound(cause)) throw cause;
    }
    return { catalog: itemsOf(catalog, "services"), priced };
  });
  const [chosenServiceId, setChosenServiceId] = useState("");
  const [visit, setVisit] = useState("");
  const [labour, setLabour] = useState("");
  const [active, setActive] = useState(true);
  const action = useAction();
  // Default to the first catalog service until the merchant picks another.
  const serviceId = chosenServiceId || field(data?.catalog[0] ?? {}, "id");
  const setServiceId = setChosenServiceId;

  async function save(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(
      () =>
        apiRequest("/api/v1/merchant/services", {
          method: "PUT",
          body: JSON.stringify({
            serviceId,
            visitPricePaise: Math.round(Number(visit) * 100),
            laborFromPaise: Math.round(Number(labour) * 100),
            active,
          }),
        }),
      t("serviceSaved"),
    );
    if (ok) reload();
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <section className="space-y-6">
      <PageTop title={t("servicesPricingTitle")} />
      <ActionStatus message={action.message} error={action.error} />
      {!data?.catalog.length ? (
        <EmptyState messageKey="noCatalogServices" />
      ) : (
        <form
          onSubmit={save}
          className="max-w-2xl space-y-4 rounded-xl border p-4"
          aria-busy={action.busy}
        >
          <Field label={t("chooseService")}>
            <select
              className="form-input"
              required
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
            >
              {data.catalog.map((service) => (
                <option key={field(service, "id")} value={field(service, "id")}>
                  {field(service, "name")} · {categoryLabel(field(service, "category"), t)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("visitPriceField")}>
              <input
                className="form-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                required
                value={visit}
                onChange={(event) => setVisit(event.target.value)}
              />
            </Field>
            <Field label={t("labourFromField")}>
              <input
                className="form-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                required
                value={labour}
                onChange={(event) => setLabour(event.target.value)}
              />
            </Field>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("activeService")}
          </label>
          <Button type="submit" disabled={action.busy || !serviceId}>
            {action.busy ? t("savingData") : t("saveService")}
          </Button>
        </form>
      )}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">{t("yourServices")}</h2>
        {!data?.priced.length ? (
          <EmptyState />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {data.priced.map((service, index) => (
              <li
                key={field(service, "service_id", "serviceId", "id") || index}
                className="space-y-1 rounded-xl border p-4"
              >
                <h3 className="font-semibold">
                  {field(service, "name") ||
                    categoryLabel(field(service, "category"), t) ||
                    field(service, "slug")}
                </h3>
                <p className="text-sm">
                  {t("visitPriceField")}:{" "}
                  {money(service.visit_price_paise ?? service.visitPricePaise, locale)} ·{" "}
                  {t("labourFromField")}:{" "}
                  {money(service.labor_from_paise ?? service.laborFromPaise, locale)}
                </p>
                <span
                  className="status"
                  data-status={service.active === false ? "inactive" : "active"}
                >
                  {service.active === false ? t("inactiveLabel") : t("activeLabel")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/* ---------------- Team (technicians CRUD) ---------------- */

export function MerchantTeam() {
  const { t } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/merchant/technicians?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const items = itemsOf(data, "technicians");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const action = useAction();

  async function save(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      if (editingId) {
        await apiRequest(`/api/v1/merchant/technicians/${encodeURIComponent(editingId)}`, {
          method: "PATCH",
          body: JSON.stringify({
            displayName: name.trim(),
            phone: phone.trim() || null,
            serviceCategories: categories,
          }),
        });
      } else {
        const payload: Record<string, unknown> = {
          displayName: name.trim(),
          serviceCategories: categories,
        };
        if (email.trim()) payload.email = email.trim();
        if (phone.trim()) payload.phone = phone.trim();
        await apiRequest("/api/v1/merchant/technicians", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
    }, t("technicianSaved"));
    if (ok) {
      setName("");
      setEmail("");
      setPhone("");
      setCategories([]);
      setEditingId(null);
      reload();
    }
  }

  async function setActive(item: ApiRecord, active: boolean) {
    const ok = await action.run(
      () =>
        apiRequest(`/api/v1/merchant/technicians/${encodeURIComponent(field(item, "id"))}`, {
          method: "PATCH",
          body: JSON.stringify({ active }),
        }),
      t("technicianSaved"),
    );
    if (ok) reload();
  }

  return (
    <section className="space-y-6">
      <PageTop title={t("team")} />
      <ActionStatus message={action.message} error={action.error} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noTechnicians" />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {items.map((item) => {
              const categoriesList = Array.isArray(item.service_categories)
                ? item.service_categories.filter(
                    (value): value is string => typeof value === "string",
                  )
                : Array.isArray(item.serviceCategories)
                  ? item.serviceCategories.filter(
                      (value): value is string => typeof value === "string",
                    )
                  : [];
              const isActive = item.active !== false;
              return (
                <li key={field(item, "id")} className="space-y-2 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold">
                      {field(item, "display_name", "displayName", "name")}
                    </h2>
                    <span className="status" data-status={isActive ? "active" : "inactive"}>
                      {isActive ? t("activeLabel") : t("inactiveLabel")}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {[field(item, "phone"), field(item, "invited_email", "email")]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-sm">
                    {categoriesList.map((category) => categoryLabel(category, t)).join(", ")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={action.busy}
                      aria-label={`${t("editAddress")}: ${field(item, "display_name", "displayName", "name")}`}
                      onClick={() => {
                        setEditingId(field(item, "id"));
                        setName(field(item, "display_name", "displayName", "name"));
                        setPhone(field(item, "phone"));
                        setCategories(categoriesList);
                      }}
                    >
                      {t("editAddress")}
                    </Button>
                    <Button
                      type="button"
                      variant={isActive ? "ghost" : "outline"}
                      disabled={action.busy}
                      aria-label={`${isActive ? t("deactivate") : t("activate")}: ${field(item, "display_name", "displayName", "name")}`}
                      onClick={() => void setActive(item, !isActive)}
                    >
                      {isActive ? t("deactivate") : t("activate")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination
            offset={offset}
            limit={PAGE_LIMIT}
            total={totalOf(data, items.length)}
            onChange={setOffset}
          />
        </>
      )}
      <form
        onSubmit={save}
        className="max-w-2xl space-y-4 rounded-xl border p-4"
        aria-busy={action.busy}
      >
        <h2 className="text-lg font-semibold">
          {editingId ? t("editAddress") : t("addTechnician")}
        </h2>
        <Field label={t("technicianName")}>
          <input
            className="form-input"
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {!editingId && (
          <Field label={t("technicianEmail")}>
            <input
              className="form-input"
              type="email"
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        )}
        <Field label={t("contactPhone")}>
          <input
            className="form-input"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            pattern="\+[1-9][0-9]{7,14}"
            maxLength={16}
            placeholder="+91 XXXXX XXXXX"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <CategoryCheckboxes value={categories} onChange={setCategories} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={action.busy}>
            {action.busy ? t("savingData") : t("addTechnician")}
          </Button>
          {editingId && (
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => {
                setEditingId(null);
                setName("");
                setPhone("");
                setCategories([]);
              }}
            >
              {t("close")}
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}

/* ---------------- Analytics + overview ---------------- */

export function MerchantAnalytics({ as }: { as?: "h2" } = {}) {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(() =>
    apiRequest<unknown>("/api/v1/merchant/analytics"),
  );
  return (
    <section className="space-y-5">
      <PageTop title={t("analyticsTitle")} as={as} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <CountCards value={data} />
      )}
    </section>
  );
}

export function MerchantOverview() {
  const { t } = useFixHub24();
  return (
    <div className="space-y-8">
      <MerchantVerificationStatus />
      <MerchantAnalytics as="h2" />
      <p className="text-sm text-muted-foreground">{t("acceptingJobsDesc")}</p>
    </div>
  );
}
