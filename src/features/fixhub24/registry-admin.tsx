import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useOptionalDemo } from "./demo-context";
import { NotAvailablePage } from "./not-available";
import { useFixHub24 } from "./context";
import { PageShell, PageTop, Notice } from "./shared";
import { DemoBookingDetail, DemoNotifications } from "./demo-pages";
import { PriceBreakdown } from "./demo-price";
import { calculate, money, type Category, type Command } from "./demo-model";
import {
  eligibility,
  entitySchemas,
  ratesFor,
  offerState,
  type Entity,
  placeLabel,
} from "./location-model";
import {
  adminLinks as links,
  freshRegistryRecord,
  isAdminPageAllowed,
  normalizeAdminPage,
  toggledRegistryRecord,
  type RecordRow,
} from "./registry-admin/model";
import {
  AdminChecks,
  AdminField,
  AdminFilterSelect,
  AdminSelectField,
} from "./registry-admin/fields";
import { RegistryList } from "./registry-admin/registry-list";
import {
  AuditSection,
  DashboardSection,
  SettingsSection,
  SupportSection,
  TrackingSection,
} from "./registry-admin/sections";
import { RegistryAdminModals } from "./registry-admin/edit-modals";
import { lt, type LocationKey } from "./location-copy";
import { statusLabel, categoryLabel } from "./demo-copy";
import { AdminHealthDiagnostics } from "./admin-health";
import { DemoOperationsAnalytics } from "./demo-operations-analytics";

export function RegistryAdmin({ page = "dashboard", id }: { page?: string; id?: string }) {
  const demo = useOptionalDemo();
  const { locale } = useFixHub24();
  const t = (k: LocationKey) => lt(k, locale);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState(id ?? "");
  const [edit, setEdit] = useState<RecordRow | null>(null);
  const [entity, setEntity] = useState<Entity>("cities");
  const [editingKind, setEditingKind] = useState("registry");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{
    type: Command["type"];
    payload: Record<string, unknown>;
  } | null>(null);
  const [priceCity, setPriceCity] = useState("tanuku");
  const [priceService, setPriceService] = useState("electrician");
  const [priceEdit, setPriceEdit] = useState<{
    visit: string;
    labor: string;
    parts: string;
    fee: string;
    commissionBps: string;
    discount: string;
  } | null>(null);
  const [undo, setUndo] = useState<{
    type: Command["type"];
    payload: Record<string, unknown>;
  } | null>(null);
  const [trackingFilter, setTrackingFilter] = useState("all");
  // Registry admin is a demo-only surface; production must fail closed.
  if (!demo) return <NotAvailablePage />;
  const store = demo;
  const admin = store.persona?.role === "admin";
  const allowed = isAdminPageAllowed(store.persona?.role, page);
  const currentPage = normalizeAdminPage(page);
  const patch = (key: string, value: unknown) =>
    setEdit((old) => (old ? { ...old, [key]: value } : old));
  const field = (key: string, label: LocationKey, value: unknown, type = "text") => (
    <AdminField fieldKey={key} label={t(label)} value={value} type={type} patch={patch} />
  );
  const selectField = (
    key: string,
    label: LocationKey,
    value: unknown,
    options: { value: string; label: string }[],
  ) => (
    <AdminSelectField
      fieldKey={key}
      label={t(label)}
      value={value}
      options={options}
      patch={patch}
    />
  );
  const checks = (
    key: string,
    label: LocationKey,
    values: unknown,
    options: { value: string; label: string }[],
  ) => (
    <AdminChecks fieldKey={key} label={t(label)} values={values} options={options} patch={patch} />
  );
  const cityOptions = store.state.registry.cities.map((c) => ({
    value: c.id,
    label: c.names[locale],
  }));
  const serviceOptions = store.state.registry.services.map((c) => ({
    value: c.id,
    label: c.names[locale],
  }));
  function start(kind: string, record: RecordRow, which: Entity = entity) {
    setEditingKind(kind);
    setEntity(which);
    setEdit(structuredClone(record));
    setReason("");
    setError("");
  }
  function fresh(which: Entity): RecordRow {
    return freshRegistryRecord(which, {
      cityId: id ?? city ?? "tanuku",
      firstLocalityId: store.state.registry.localities[0]?.id ?? "",
      firstCategoryId: store.state.registry.categories[0]?.id ?? "electrician",
    });
  }
  async function confirmAction() {
    if (!pending) return;
    const r = await store.act(pending);
    if (r.ok) {
      setPending(null);
      setEdit(null);
      setError("");
    } else setError(t("validation"));
  }
  function requestSave() {
    if (!edit || !reason.trim()) {
      setError(t("validation"));
      return;
    }
    if (editingKind === "registry") {
      const parsed = entitySchemas[entity].safeParse(edit);
      if (!parsed.success) {
        setError(t("validation"));
        return;
      }
      const before = (store.state.registry[entity] as { id: string }[]).find(
        (r) => r.id === edit.id,
      );
      if (before)
        setUndo({
          type: "registry",
          payload: {
            entity,
            recordId: edit.id,
            record: before,
            reason: "SAMPLE undo previous edit",
          },
        });
      setPending({
        type: "registry",
        payload: { entity, recordId: edit.id, record: parsed.data, reason },
      });
    } else
      setPending({
        type: editingKind === "merchant" ? "merchant_edit" : "person_edit",
        payload: { record: edit, reason },
      });
  }
  function registryList(which: Entity, records?: RecordRow[]) {
    return (
      <RegistryList
        which={which}
        records={records ?? (store.state.registry[which] as unknown as RecordRow[])}
        query={query}
        admin={admin}
        locale={locale}
        t={t}
        cityName={(cityId) =>
          store.state.registry.cities.find((c) => c.id === cityId)?.names[locale]
        }
        onNew={(entityKind) => start("registry", fresh(entityKind), entityKind)}
        onEdit={(record, entityKind) => start("registry", record, entityKind)}
        onToggle={(record, entityKind) =>
          start("registry", toggledRegistryRecord(entityKind, record), entityKind)
        }
        onDelete={(record, entityKind) => {
          setReason("");
          setPending({
            type: "registry",
            payload: {
              entity: entityKind,
              recordId: record.id,
              action: "delete",
              reason: "SAMPLE guarded deletion",
            },
          });
        }}
      />
    );
  }
  const leadRecords = store.state.bookings.filter(
    (b) =>
      (!id || !page.includes("lead") || b.id === id) &&
      (!city || (b.cityId ?? b.location?.cityId ?? "tanuku") === city) &&
      (!merchant || b.merchantId === merchant || b.offers.includes(merchant)) &&
      (!category || b.category === category) &&
      (!status || b.status === status) &&
      (!from || b.date >= from) &&
      (!to || b.date <= to) &&
      `${b.id} ${b.zone} ${b.problem}`.toLowerCase().includes(query.toLowerCase()),
  );
  const lead = leadRecords.find((b) => b.id === selected) ?? leadRecords[0];
  const filter = (
    label: LocationKey,
    value: string,
    set: (v: string) => void,
    options: { value: string; label: string }[],
  ) => (
    <AdminFilterSelect
      label={t(label)}
      allLabel={t("all")}
      value={value}
      set={set}
      options={options}
    />
  );
  let content: ReactNode;
  if (currentPage === "health") content = <AdminHealthDiagnostics locale={locale} />;
  else if (currentPage === "cities")
    content = (
      <div className="space-y-8">
        {registryList(
          "cities",
          id
            ? (store.state.registry.cities.filter((c) => c.id === id) as unknown as RecordRow[])
            : undefined,
        )}
        {id && (
          <>
            {registryList(
              "localities",
              store.state.registry.localities.filter(
                (l) => l.cityId === id,
              ) as unknown as RecordRow[],
            )}
            {registryList(
              "areas",
              store.state.registry.areas.filter((a) => a.cityId === id) as unknown as RecordRow[],
            )}
            {registryList(
              "services",
              store.state.registry.services.filter((s) =>
                s.cityIds.includes(id),
              ) as unknown as RecordRow[],
            )}
          </>
        )}
      </div>
    );
  else if (currentPage === "categories" || currentPage === "services")
    content = registryList(currentPage);
  else if (currentPage === "merchants") {
    const rows = store.state.merchants.filter(
      (m) =>
        (!id || m.id === id) &&
        (!city || m.cityIds?.includes(city)) &&
        (!category || m.skills.includes(category as Category)) &&
        (!status || m.status === status) &&
        `${m.id} ${m.name}`.toLowerCase().includes(query.toLowerCase()),
    );
    content = (
      <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-6">
          {filter("city", city, setCity, cityOptions)}
          {filter(
            "categories",
            category,
            setCategory,
            store.state.registry.categories.map((c) => ({ value: c.id, label: c.names[locale] })),
          )}
          {filter(
            "status",
            status,
            setStatus,
            (["active", "pending", "suspended", "unavailable"] as const).map((v) => ({
              value: v,
              label: t(v),
            })),
          )}
        </div>
        {admin && (
          <Button
            onClick={() =>
              start("merchant", {
                id: "",
                name: "SAMPLE ",
                status: "pending",
                verification: "pending",
                capacity: 1,
                hours: "08:00–20:00",
                cityIds: [],
                zones: [],
                skills: [],
                serviceIds: [],
                workDays: [0, 1, 2, 3, 4, 5, 6],
                blackouts: [],
                travelRadiusKm: 3,
              })
            }
          >
            {t("new")}
          </Button>
        )}
        <div className="grid gap-4 xl:grid-cols-2 mt-4">
          {rows.map((m) => (
            <article className="service-card" key={m.id}>
              <h2>{m.name}</h2>
              <p>
                {t(m.status)} · {m.capacity} {t("capacity")}
              </p>
              <p>{placeLabel(m.zones.join(" · "), locale)}</p>
              <p>
                {m.hours} · {m.skills.map((c) => categoryLabel(c, locale)).join(" · ")}
              </p>
              <p>{t("terms")}</p>
              <Button asChild variant="outline">
                <Link to="/admin/merchants/$id" params={{ id: m.id }}>
                  {t("details")}
                </Link>
              </Button>
              {admin && (
                <Button
                  className="ml-2"
                  variant="outline"
                  onClick={() =>
                    start("merchant", {
                      ...m,
                      cityIds: m.cityIds ?? ["tanuku"],
                      serviceIds: m.serviceIds ?? m.skills,
                      verification:
                        m.verification ??
                        (m.status === "pending"
                          ? "pending"
                          : m.status === "suspended"
                            ? "suspended"
                            : "approved"),
                      workDays: m.workDays ?? [0, 1, 2, 3, 4, 5, 6],
                      blackouts: m.blackouts ?? [],
                      travelRadiusKm: m.travelRadiusKm ?? 3,
                    } as unknown as RecordRow)
                  }
                >
                  {t("edit")}
                </Button>
              )}
              <h3 className="mt-4">{t("leads")}</h3>
              {store.state.bookings
                .filter((b) => b.merchantId === m.id || b.offers.includes(m.id))
                .map((b) => (
                  <p key={b.id} className="py-2">
                    <Link className="text-link" to="/admin/leads/$id" params={{ id: b.id }}>
                      {b.id}
                    </Link>{" "}
                    ·{" "}
                    {b.merchantId === m.id
                      ? statusLabel(b.status, locale)
                      : lt(offerState(b, m.id) as LocationKey, locale)}
                  </p>
                ))}
            </article>
          ))}
        </div>
        {!rows.length && <p>{t("noData")}</p>}
      </>
    );
  } else if (currentPage === "leads" || currentPage === "dispatch")
    content = (
      <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
          {filter("city", city, setCity, cityOptions)}
          {filter(
            "merchants",
            merchant,
            setMerchant,
            store.state.merchants.map((m) => ({ value: m.id, label: m.name })),
          )}
          {filter(
            "categories",
            category,
            setCategory,
            store.state.registry.categories.map((c) => ({ value: c.id, label: c.names[locale] })),
          )}
          {filter(
            "status",
            status,
            setStatus,
            [...new Set(store.state.bookings.map((b) => b.status))].map((v) => ({
              value: v,
              label: statusLabel(v, locale),
            })),
          )}
          <label className="form-label">
            {t("fromDate")}
            <input
              className="form-input mt-2"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="form-label">
            {t("toDate")}
            <input
              className="form-input mt-2"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        <div className="demo-master-detail">
          <div className="demo-job-list">
            {leadRecords.map((b) => (
              <Button
                key={b.id}
                className="demo-job-button"
                variant={lead?.id === b.id ? "secondary" : "outline"}
                onClick={() => setSelected(b.id)}
              >
                <span>
                  <strong>
                    {b.id} · {placeLabel(b.cityName ?? "Tanuku", locale)}
                  </strong>
                  <span>
                    {categoryLabel(b.category, locale)} · {statusLabel(b.status, locale)}
                  </span>
                  <span>
                    {placeLabel(b.zone, locale)} · {b.date} · {money(b.estimate.total, locale)}
                  </span>
                </span>
              </Button>
            ))}
            {!leadRecords.length && <p>{t("noData")}</p>}
          </div>
          {lead && (
            <section className="min-w-0">
              <Button asChild variant="outline">
                <Link to="/admin/leads/$id" params={{ id: lead.id }}>
                  {t("details")}
                </Link>
              </Button>
              <h3 className="mt-4">{t("dispatch")}</h3>
              <div className="space-y-2 my-4">
                {store.state.merchants.map((m) => {
                  const reasons = eligibility(store.state, m, {
                    category: lead.category,
                    zone: lead.zone,
                    slot: lead.slot,
                    date: lead.date,
                    serviceId: lead.serviceId,
                    location: lead.location,
                  });
                  return (
                    <div className="border-b py-3" key={m.id}>
                      <strong>{m.name}</strong>
                      <p>{reasons.length ? reasons.map((r) => t(r)).join(" · ") : t("eligible")}</p>
                      {lead.offers.includes(m.id) && (
                        <p>{lt(offerState(lead, m.id) as LocationKey, locale)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
              <DemoBookingDetail key={lead.id} booking={lead} />
            </section>
          )}
        </div>
      </>
    );
  else if (["users", "technicians", "operations"].includes(currentPage)) {
    const rows = store.state.personas.filter(
      (p) =>
        (currentPage === "users" ||
          p.role === (currentPage === "technicians" ? "technician" : "operations")) &&
        `${p.id} ${p.name}`.toLowerCase().includes(query.toLowerCase()),
    );
    content = (
      <>
        <Button
          onClick={() =>
            start("person", {
              id: "",
              name: "SAMPLE ",
              role:
                currentPage === "technicians"
                  ? "technician"
                  : currentPage === "operations"
                    ? "operations"
                    : "customer",
              deactivated: false,
              unavailable: false,
              merchantId: "",
            })
          }
        >
          {t("new")}
        </Button>
        <div className="grid gap-3 md:grid-cols-2 mt-4">
          {rows.map((p) => (
            <article key={p.id} className="service-card">
              <h3>{p.name}</h3>
              <p>
                {t("role")}:{" "}
                {locale === "te-IN"
                  ? {
                      customer: "కస్టమర్",
                      merchant: "వ్యాపారి",
                      technician: "సాంకేతిక నిపుణుడు",
                      operations: "నిర్వహణ",
                      admin: "అడ్మిన్",
                    }[p.role]
                  : p.role}{" "}
                · {p.deactivated ? t("deactivated") : t("active")}
              </p>
              <p className="text-xs">{p.id}</p>
              <Button
                disabled={p.id === store.persona?.id}
                variant="outline"
                onClick={() =>
                  start("person", {
                    ...p,
                    deactivated: p.deactivated ?? false,
                    unavailable: p.unavailable ?? false,
                    merchantId: p.merchantId ?? "",
                  } as unknown as RecordRow)
                }
              >
                {t("edit")}
              </Button>
            </article>
          ))}
        </div>
      </>
    );
  } else if (currentPage === "pricing") {
    const service =
      store.state.registry.services.find((s) => s.id === priceService) ??
      store.state.registry.services[0];
    const rates = service
      ? ratesFor(store.state, priceCity, service.id, service.pricingCategory)
      : store.state.policy.electrician;
    const values = priceEdit ?? {
      visit: String(rates.visit),
      labor: String(rates.labor),
      parts: String(rates.parts),
      fee: String(rates.fee),
      commissionBps: String(rates.commissionBps),
      discount: String(rates.discount),
    };
    content = (
      <div className="content-grid">
        <section className="space-y-4">
          <label className="form-label">
            {t("city")}
            <select
              className="form-input mt-2"
              value={priceCity}
              onChange={(e) => {
                setPriceCity(e.target.value);
                setPriceEdit(null);
              }}
            >
              {cityOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-label">
            {t("services")}
            <select
              className="form-input mt-2"
              value={priceService}
              onChange={(e) => {
                setPriceService(e.target.value);
                setPriceEdit(null);
              }}
            >
              {serviceOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              ["visit", "fee"],
              ["labor", "labor"],
              ["parts", "parts"],
              ["fee", "pricing"],
              ["commissionBps", "pricing"],
              ["discount", "pricing"],
            ] as const
          ).map(([k, label]) => (
            <label className="form-label block" key={k}>
              {k === "fee"
                ? locale === "te-IN"
                  ? "ప్లాట్‌ఫారమ్ రుసుము · డెమో ఊహ"
                  : "Platform fee · demo hypothesis"
                : k === "commissionBps"
                  ? locale === "te-IN"
                    ? "కమీషన్ బేసిస్ పాయింట్లు · డిఫాల్ట్ 0"
                    : "Commission basis points · default 0"
                  : k === "discount"
                    ? locale === "te-IN"
                      ? "డెమో తగ్గింపు"
                      : "Demo discount"
                    : t(label)}
              <input
                className="form-input mt-2"
                type="number"
                min="0"
                step="0.01"
                value={values[k]}
                onChange={(e) => setPriceEdit({ ...values, [k]: e.target.value })}
              />
            </label>
          ))}
          <Notice warning>{t("collection")}</Notice>
          <Button
            onClick={() => {
              const next = {
                ...rates,
                ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)])),
              };
              try {
                calculate(next);
                setPending({
                  type: "policy",
                  payload: {
                    category: service?.pricingCategory ?? "electrician",
                    cityId: priceCity,
                    serviceId: service?.id ?? "electrician",
                    rates: next,
                  },
                });
              } catch {
                setError(t("validation"));
              }
            }}
          >
            {t("saveChanges")}
          </Button>
        </section>
        <aside className="summary-panel">
          <PriceBreakdown price={calculate(rates)} merchant />
          <p>{t("fixture")}</p>
        </aside>
      </div>
    );
  } else if (currentPage === "notifications") content = <DemoNotifications showTitle={false} />;
  else if (currentPage === "support")
    content = (
      <SupportSection
        state={store.state}
        query={query}
        locale={locale}
        t={t}
        onToggleTicket={(ticket) =>
          setPending({
            type: "ticket_edit",
            payload: {
              ticketId: ticket.id,
              status: ticket.status === "resolved" ? "open" : "resolved",
            },
          })
        }
      />
    );
  else if (currentPage === "audit")
    content = <AuditSection state={store.state} query={query} locale={locale} t={t} />;
  else if (currentPage === "analytics") {
    content = (
      <DemoOperationsAnalytics
        bookings={store.state.bookings}
        merchants={store.state.merchants}
        locale={locale}
      />
    );
  } else if (currentPage === "tracking") {
    content = (
      <TrackingSection
        state={store.state}
        query={query}
        locale={locale}
        t={t}
        trackingFilter={trackingFilter}
        setTrackingFilter={setTrackingFilter}
      />
    );
  } else if (currentPage === "settings") content = <SettingsSection t={t} />;
  else content = <DashboardSection state={store.state} locale={locale} t={t} />;
  return (
    <PageShell role="admin">
      <main id="main" className="wrap pb-10">
        <PageTop
          title={`${locale === "te-IN" ? "డెమో నిర్వహణ" : "Demo administration"} · ${lt((currentPage in { ...Object.fromEntries(links.map(([, k]) => [k, true])) } ? currentPage : "dashboard") as LocationKey, locale)}`}
          desc={t("terms")}
        />
        {!allowed ? (
          <Notice warning>
            {locale === "te-IN"
              ? "ఈ డెమో పాత్రకు అనుమతి లేదు. పాత్రను మార్చండి."
              : "This demo role cannot open this screen. Switch persona."}
          </Notice>
        ) : (
          <div className="grid min-w-0 gap-6 md:grid-cols-[150px_minmax(0,1fr)] lg:grid-cols-[190px_minmax(0,1fr)]">
            <nav className="flex flex-wrap md:flex-col gap-2" aria-label={t("dashboard")}>
              {links
                .filter(
                  ([, k]) =>
                    admin ||
                    [
                      "dashboard",
                      "leads",
                      "dispatch",
                      "support",
                      "notifications",
                      "audit",
                    ].includes(k),
                )
                .map(([to, k]) => (
                  <Button
                    key={to}
                    asChild
                    variant={currentPage === k ? "secondary" : "ghost"}
                    className="justify-start h-auto min-h-11 whitespace-normal"
                  >
                    <Link to={to}>{t(k)}</Link>
                  </Button>
                ))}
            </nav>
            <div className="min-w-0">
              <label className="form-label">
                {t("searchRecords")}
                <input
                  className="form-input mt-2 mb-6"
                  value={query}
                  maxLength={120}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {content}
              {undo && admin && (
                <Button
                  className="mt-6"
                  variant="outline"
                  onClick={() => {
                    setPending(undo);
                    setUndo(null);
                  }}
                >
                  {t("undo")}
                </Button>
              )}
              {(error || store.error) && (
                <p role="alert" className="text-destructive my-3">
                  {error || store.error}
                </p>
              )}
            </div>
          </div>
        )}
        <RegistryAdminModals
          edit={edit}
          setEdit={setEdit}
          editingKind={editingKind}
          locale={locale}
          t={t}
          patch={patch}
          field={field}
          selectField={selectField}
          checks={checks}
          cityOptions={cityOptions}
          serviceOptions={serviceOptions}
          state={store.state}
          reason={reason}
          setReason={setReason}
          error={error}
          busy={store.busy}
          onSave={requestSave}
          pending={pending}
          setPending={setPending}
          onConfirm={confirmAction}
        />
      </main>
    </PageShell>
  );
}
