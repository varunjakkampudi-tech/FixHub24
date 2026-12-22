import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import {
  ActionStatus,
  EmptyState,
  ErrorState,
  LoadingState,
  asRecord,
  errorText,
  field,
  itemsOf,
  useLoad,
} from "./real-shared";

function download(path: string) {
  const a = document.createElement("a");
  a.href = path;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function DataExportPanel() {
  const { t } = useFixHub24();
  return (
    <section className="summary-panel space-y-3" aria-labelledby="data-export-title">
      <h2 id="data-export-title" className="text-lg font-semibold">
        {t("dataExportTitle")}
      </h2>
      <p>{t("dataExportDesc")}</p>
      <Button type="button" onClick={() => download("/api/v1/customer/data-export")}>
        {t("dataExportTitle")}
      </Button>
    </section>
  );
}

export function RebookButton({ bookingId, status }: { bookingId: string; status: string }) {
  const { t } = useFixHub24();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  if (status !== "completed" && status !== "cancelled") return null;
  async function rebook() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiRequest(`/api/v1/customer/bookings/${encodeURIComponent(bookingId)}/rebook`, {
        method: "POST",
        headers: { "Idempotency-Key": `rebook-${bookingId}-${Date.now()}` },
        body: JSON.stringify({}),
      });
      setMessage(t("rebookDone"));
    } catch (cause) {
      setError(errorText(cause, t));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <Button type="button" disabled={busy} onClick={() => void rebook()}>
        {t("rebook")}
      </Button>
      <ActionStatus message={message} error={error} />
    </span>
  );
}

export function FavouritesPanel() {
  const { t } = useFixHub24();
  const merchants = useLoad(
    () => apiRequest<unknown>("/api/v1/customer/favourites?kind=merchant&limit=50&offset=0"),
    [],
  );
  const services = useLoad(
    () => apiRequest<unknown>("/api/v1/customer/favourites?kind=service&limit=50&offset=0"),
    [],
  );
  const [error, setError] = useState("");
  async function remove(kind: "merchants" | "services", id: string) {
    try {
      await apiRequest(`/api/v1/customer/favourites/${kind}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      merchants.reload();
      services.reload();
    } catch (cause) {
      setError(errorText(cause, t));
    }
  }
  const merchantItems = itemsOf(merchants.data);
  const serviceItems = itemsOf(services.data);
  return (
    <section className="summary-panel space-y-3" aria-labelledby="favourites-title">
      <h2 id="favourites-title" className="text-lg font-semibold">
        {t("favouritesTitle")}
      </h2>
      <ActionStatus message="" error={error} />
      {merchants.loading || services.loading ? (
        <LoadingState />
      ) : merchants.error || services.error ? (
        <ErrorState
          error={merchants.error || services.error}
          onRetry={() => {
            merchants.reload();
            services.reload();
          }}
        />
      ) : merchantItems.length + serviceItems.length === 0 ? (
        <EmptyState messageKey="favouritesEmpty" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {merchantItems.map((item) => (
            <li key={field(item, "merchantId") || field(item, "id")} className="summary-panel">
              <span className="font-semibold">
                {field(item, "businessName") || field(item, "name")}
              </span>{" "}
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void remove("merchants", field(item, "merchantId") || field(item, "id"))
                }
              >
                {t("removeFavourite")}
              </Button>
            </li>
          ))}
          {serviceItems.map((item) => (
            <li key={field(item, "serviceId") || field(item, "id")} className="summary-panel">
              <span className="font-semibold">{field(item, "name")}</span>{" "}
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void remove("services", field(item, "serviceId") || field(item, "id"))
                }
              >
                {t("removeFavourite")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ProviderProfilesPanel() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>("/api/v1/providers?limit=24&offset=0"),
    [],
  );
  const items = itemsOf(data, "providers");
  return (
    <section className="space-y-4" aria-labelledby="providers-title">
      <h2 id="providers-title" className="text-xl font-semibold">
        {t("providersTitle")}
      </h2>
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <EmptyState messageKey="providersEmpty" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const rating = asRecord(item.rating);
            const average = rating.average;
            const count = Number(rating.count ?? 0);
            return (
              <li key={field(item, "id")} className="summary-panel space-y-2">
                <h3 className="font-semibold">{field(item, "businessName")}</h3>
                <p>
                  {typeof average === "number" && count > 0
                    ? `★ ${average.toFixed(1)} (${count})`
                    : t("noRatingYet")}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function rupees(paise: unknown): string {
  const value = Number(paise ?? 0);
  return `₹${(Number.isFinite(value) ? value / 100 : 0).toLocaleString("en-IN")}`;
}

export function MerchantEarningsPanel() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>("/api/v1/merchant/earnings?limit=50&offset=0"),
    [],
  );
  const items = itemsOf(data);
  const totals = asRecord(asRecord(data).totals);
  return (
    <section className="summary-panel space-y-3" aria-labelledby="earnings-title">
      <h2 id="earnings-title" className="text-lg font-semibold">
        {t("earningsTitle")}
      </h2>
      <p>{t("earningsDesc")}</p>
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <EmptyState messageKey="earningsEmpty" />
      ) : (
        <>
          <p className="font-mono">
            {rupees(totals.grossPaise)} · {String(totals.entries ?? items.length)}
          </p>
          <ul className="grid gap-2">
            {items.map((item, index) => (
              <li
                key={field(item, "bookingId") || index}
                className="flex flex-wrap justify-between gap-2"
              >
                <span>{field(item, "serviceName") || field(item, "bookingId")}</span>
                <span className="font-mono">{rupees(item.netPaise ?? item.grossPaise)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => download("/api/v1/merchant/exports/earnings.csv")}
        >
          {t("downloadCsv")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => download("/api/v1/merchant/exports/bookings.csv")}
        >
          {t("bookings")} CSV
        </Button>
      </div>
    </section>
  );
}

export function AdminCsvExportsPanel() {
  const { t } = useFixHub24();
  const datasets: [string, string][] = [
    ["bookings", t("bookings")],
    ["merchants", "Merchants"],
    ["disputes", "Disputes"],
    ["audit-log", "Audit log"],
  ];
  return (
    <section className="summary-panel space-y-3" aria-labelledby="csv-exports-title">
      <h2 id="csv-exports-title" className="text-lg font-semibold">
        {t("csvExportsTitle")}
      </h2>
      <div className="flex flex-wrap gap-3">
        {datasets.map(([name, label]) => (
          <Button
            key={name}
            type="button"
            variant="outline"
            onClick={() => download(`/api/v1/admin/exports/${name}.csv`)}
          >
            {label} CSV
          </Button>
        ))}
      </div>
    </section>
  );
}
