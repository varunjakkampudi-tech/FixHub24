import type { ReactNode } from "react";
import { useOptionalDemo } from "../demo-context";
import { NotAvailablePage } from "../not-available";
import { useFixHub24 } from "../context";
import { DemoNotifications } from "../demo-pages";
import type { RecordRow } from "./model";
import {
  AuditSection,
  DashboardSection,
  SettingsSection,
  SupportSection,
  TrackingSection,
} from "./sections";
import { RegistryAdminModals } from "./edit-modals";
import { MerchantsSection } from "./merchants-section";
import { LeadsSection } from "./leads-section";
import { PeopleSection } from "./people-section";
import { PricingSection } from "./pricing-section";
import { RegistryAdminShell } from "./shell";
import { useRegistryAdmin } from "./use-registry-admin";
import { AdminHealthDiagnostics } from "../admin-health";
import { DemoOperationsAnalytics } from "../demo-operations-analytics";

/**
 * Demo-only registry administration. State/handlers live in
 * useRegistryAdmin, page sections in the sibling *-section modules and
 * the frame in shell.tsx; this component only routes `page` to a section.
 * Production must fail closed: without a demo store it is unavailable.
 */
export function RegistryAdmin({ page = "dashboard", id }: { page?: string; id?: string }) {
  const demo = useOptionalDemo();
  const { locale } = useFixHub24();
  const registry = useRegistryAdmin(demo, locale, page, id);
  if (!demo) return <NotAvailablePage />;
  const store = demo;
  const { t, currentPage, registryList, filter, start } = registry;
  const state = store.state;

  let content: ReactNode;
  if (currentPage === "health") content = <AdminHealthDiagnostics locale={locale} />;
  else if (currentPage === "cities")
    content = (
      <div className="space-y-8">
        {registryList(
          "cities",
          id
            ? (state.registry.cities.filter((c) => c.id === id) as unknown as RecordRow[])
            : undefined,
        )}
        {id && (
          <>
            {registryList(
              "localities",
              state.registry.localities.filter((l) => l.cityId === id) as unknown as RecordRow[],
            )}
            {registryList(
              "areas",
              state.registry.areas.filter((a) => a.cityId === id) as unknown as RecordRow[],
            )}
            {registryList(
              "services",
              state.registry.services.filter((s) =>
                s.cityIds.includes(id),
              ) as unknown as RecordRow[],
            )}
          </>
        )}
      </div>
    );
  else if (currentPage === "categories" || currentPage === "services")
    content = registryList(currentPage);
  else if (currentPage === "merchants")
    content = (
      <MerchantsSection
        state={state}
        id={id}
        query={registry.query}
        city={registry.city}
        setCity={registry.setCity}
        category={registry.category}
        setCategory={registry.setCategory}
        status={registry.status}
        setStatus={registry.setStatus}
        cityOptions={registry.cityOptions}
        admin={registry.admin}
        locale={locale}
        t={t}
        filter={filter}
        onStart={start}
      />
    );
  else if (currentPage === "leads" || currentPage === "dispatch")
    content = (
      <LeadsSection
        state={state}
        id={id}
        page={page}
        query={registry.query}
        city={registry.city}
        setCity={registry.setCity}
        merchant={registry.merchant}
        setMerchant={registry.setMerchant}
        category={registry.category}
        setCategory={registry.setCategory}
        status={registry.status}
        setStatus={registry.setStatus}
        from={registry.from}
        setFrom={registry.setFrom}
        to={registry.to}
        setTo={registry.setTo}
        selected={registry.selected}
        setSelected={registry.setSelected}
        cityOptions={registry.cityOptions}
        locale={locale}
        t={t}
        filter={filter}
      />
    );
  else if (["users", "technicians", "operations"].includes(currentPage))
    content = (
      <PeopleSection
        state={state}
        currentPage={currentPage}
        query={registry.query}
        personaId={store.persona?.id}
        locale={locale}
        t={t}
        onStart={start}
      />
    );
  else if (currentPage === "pricing")
    content = (
      <PricingSection
        state={state}
        priceCity={registry.priceCity}
        setPriceCity={registry.setPriceCity}
        priceService={registry.priceService}
        setPriceService={registry.setPriceService}
        priceEdit={registry.priceEdit}
        setPriceEdit={registry.setPriceEdit}
        cityOptions={registry.cityOptions}
        serviceOptions={registry.serviceOptions}
        locale={locale}
        t={t}
        onPending={registry.setPending}
        onError={registry.setError}
      />
    );
  else if (currentPage === "notifications") content = <DemoNotifications showTitle={false} />;
  else if (currentPage === "support")
    content = (
      <SupportSection
        state={state}
        query={registry.query}
        locale={locale}
        t={t}
        onToggleTicket={(ticket) =>
          registry.setPending({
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
    content = <AuditSection state={state} query={registry.query} locale={locale} t={t} />;
  else if (currentPage === "analytics")
    content = (
      <DemoOperationsAnalytics
        bookings={state.bookings}
        merchants={state.merchants}
        locale={locale}
      />
    );
  else if (currentPage === "tracking")
    content = (
      <TrackingSection
        state={state}
        query={registry.query}
        locale={locale}
        t={t}
        trackingFilter={registry.trackingFilter}
        setTrackingFilter={registry.setTrackingFilter}
      />
    );
  else if (currentPage === "settings") content = <SettingsSection t={t} />;
  else content = <DashboardSection state={state} locale={locale} t={t} />;

  return (
    <RegistryAdminShell
      locale={locale}
      currentPage={currentPage}
      allowed={registry.allowed}
      admin={registry.admin}
      query={registry.query}
      setQuery={registry.setQuery}
      content={content}
      showUndo={Boolean(registry.undo && registry.admin)}
      onUndo={() => {
        if (registry.undo) registry.setPending(registry.undo);
        registry.setUndo(null);
      }}
      error={registry.error}
      storeError={store.error}
      t={t}
    >
      <RegistryAdminModals
        edit={registry.edit}
        setEdit={registry.setEdit}
        editingKind={registry.editingKind}
        locale={locale}
        t={t}
        patch={registry.patch}
        field={registry.field}
        selectField={registry.selectField}
        checks={registry.checks}
        cityOptions={registry.cityOptions}
        serviceOptions={registry.serviceOptions}
        state={state}
        reason={registry.reason}
        setReason={registry.setReason}
        error={registry.error}
        busy={store.busy}
        onSave={registry.requestSave}
        pending={registry.pending}
        setPending={registry.setPending}
        onConfirm={registry.confirmAction}
      />
    </RegistryAdminShell>
  );
}
