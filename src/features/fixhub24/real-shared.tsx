import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ApiError } from "./api-client";
import { useFixHub24 } from "./context";
import type { MessageKey } from "./locales";
import { Inbox } from "lucide-react";
import { Notice } from "./shared";

/** Loose record from an API list endpoint (snake_case or camelCase). */
export type ApiRecord = Record<string, unknown>;
export function asRecord(value: unknown): ApiRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as ApiRecord) : {};
}

/** Items from `{items:[...]}`, a bare array, or `{<key>:[...]}` envelopes. */
export function itemsOf<T = ApiRecord>(value: unknown, key?: string): T[] {
  if (Array.isArray(value)) return value as T[];
  const record = asRecord(value);
  if (Array.isArray(record.items)) return record.items as T[];
  if (key && Array.isArray(record[key])) return record[key] as T[];
  return [];
}

export function totalOf(value: unknown, fallback: number): number {
  const pagination = asRecord(asRecord(value).pagination);
  const total = Number(pagination.total);
  return Number.isFinite(total) ? total : fallback;
}

/** First non-empty string/number among alternate field names. */
export function field(record: ApiRecord, ...names: string[]): string {
  for (const name of names) {
    const value = record[name];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

export function money(paise: unknown, locale: string): string {
  const amount = Number(paise);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount / 100);
}

export function dateTime(value: unknown, locale: string, fallback: string): string {
  if (typeof value !== "string" || !value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? fallback
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** Honest error text: 404 = endpoint not deployed yet, 403 = no access. */
export function errorText(cause: unknown, t: (key: MessageKey) => string): string {
  if (cause instanceof ApiError && cause.status === 404) return t("featureUnavailable");
  if (cause instanceof ApiError && cause.status === 403) return t("accessDeniedReal");
  if (cause instanceof Error && cause.message) return cause.message;
  return t("loadFailed");
}

export function isNotFound(cause: unknown): boolean {
  return cause instanceof ApiError && cause.status === 404;
}

type LoadState<T> = {
  data: T | null;
  setData: (value: T | null) => void;
  loading: boolean;
  error: string;
  reload: () => void;
};

/**
 * Load once per dependency change; `reload` refetches with a status region.
 * The settled result is tagged with the request key that produced it, so
 * `loading`/`error` derive from the current key instead of an effect
 * resetting them. Previous data stays visible while a reload is in flight.
 */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []): LoadState<T> {
  const { t } = useFixHub24();
  const loaderRef = useRef(loader);
  const tRef = useRef(t);
  // Latest-ref sync after commit; declared before the load effect so a
  // dependency change always loads with the newest loader/locale.
  useEffect(() => {
    loaderRef.current = loader;
    tRef.current = t;
  });
  const [nonce, setNonce] = useState(0);
  const requestKey = `${JSON.stringify(deps)}#${nonce}`;
  const [result, setResult] = useState<{ key: string | null; data: T | null; error: string }>({
    key: null,
    data: null,
    error: "",
  });
  useEffect(() => {
    let active = true;
    loaderRef
      .current()
      .then((value) => {
        if (active) setResult({ key: requestKey, data: value, error: "" });
      })
      .catch((cause: unknown) => {
        if (active)
          setResult((current) => ({
            key: requestKey,
            data: current.data,
            error: errorText(cause, tRef.current),
          }));
      });
    return () => {
      active = false;
    };
  }, [requestKey]);
  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback(
    (value: T | null) => setResult((current) => ({ ...current, data: value })),
    [],
  );
  const settled = result.key === requestKey;
  return {
    data: result.data,
    setData,
    loading: !settled,
    error: settled ? result.error : "",
    reload,
  };
}

export function LoadingState() {
  const { t } = useFixHub24();
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-3">
      <p>{t("loadingData")}</p>
      {[0, 1].map((item) => (
        <div
          key={item}
          aria-hidden="true"
          className="skeleton h-24 rounded-lg border border-border"
        />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: string; onRetry?: () => void }) {
  const { t } = useFixHub24();
  return (
    <div className="space-y-3">
      <Notice error>{error}</Notice>
      {onRetry && (
        <Button type="button" variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ messageKey = "emptyList" }: { messageKey?: MessageKey }) {
  const { t } = useFixHub24();
  return (
    <div role="status" className="empty-inline">
      <Inbox aria-hidden="true" />
      <p>{t(messageKey)}</p>
    </div>
  );
}

/** aria-live status + alert regions for form/action outcomes. */
export function ActionStatus({ message, error }: { message?: string; error?: string }) {
  return (
    <>
      {message && (
        <div role="status" aria-live="polite">
          <Notice>{message}</Notice>
        </div>
      )}
      {error && <Notice error>{error}</Notice>}
    </>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="form-group block">
      <span className="form-label">{label}</span>
      {children}
    </label>
  );
}

export function Pagination({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  const { t } = useFixHub24();
  if (total <= limit && offset === 0) return null;
  // aria-disabled, not disabled: paging to the first/last page would
  // otherwise disable the focused button and drop focus to <body>.
  const atStart = offset <= 0;
  const atEnd = offset + limit >= total;
  return (
    <nav aria-label={t("paginationLabel")} className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="outline"
        aria-disabled={atStart || undefined}
        className={atStart ? "cursor-not-allowed opacity-60" : undefined}
        onClick={() => {
          if (!atStart) onChange(Math.max(0, offset - limit));
        }}
      >
        {t("previousPage")}
      </Button>
      <span role="status">
        {total === 0 ? 0 : offset + 1}–{Math.min(offset + limit, total)} / {total}{" "}
        {t("totalRecords")}
      </span>
      <Button
        type="button"
        variant="outline"
        aria-disabled={atEnd || undefined}
        className={atEnd ? "cursor-not-allowed opacity-60" : undefined}
        onClick={() => {
          if (!atEnd) onChange(offset + limit);
        }}
      >
        {t("nextPage")}
      </Button>
    </nav>
  );
}

export const serviceCategories = ["electrician", "plumbing", "ac", "appliance"] as const;
export type ServiceCategory = (typeof serviceCategories)[number];

const categoryKeys: Record<ServiceCategory, MessageKey> = {
  electrician: "catElectrician",
  plumbing: "catPlumbing",
  ac: "catAc",
  appliance: "catAppliance",
};

export function CategoryCheckboxes({
  value,
  onChange,
}: {
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const { t } = useFixHub24();
  return (
    <fieldset className="form-group">
      <legend className="form-label">{t("serviceCategoriesField")}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {serviceCategories.map((category) => (
          <label key={category} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={value.includes(category)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, category]
                    : value.filter((item) => item !== category),
                )
              }
            />
            {t(categoryKeys[category])}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function categoryLabel(category: string, t: (key: MessageKey) => string): string {
  return (serviceCategories as readonly string[]).includes(category)
    ? t(categoryKeys[category as ServiceCategory])
    : category;
}

/** Numeric count cards from an analytics/counts payload; nothing invented. */
export function CountCards({ value }: { value: unknown }) {
  const record = asRecord(value);
  const nested = asRecord(record.analytics ?? record.counts ?? record.summary);
  const source = Object.keys(nested).length ? nested : record;
  const entries: [string, number][] = [];
  for (const [key, entry] of Object.entries(source)) {
    if (typeof entry === "number" && Number.isFinite(entry)) entries.push([key, entry]);
    else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      for (const [subKey, subEntry] of Object.entries(entry as ApiRecord)) {
        if (typeof subEntry === "number" && Number.isFinite(subEntry))
          entries.push([`${key} · ${subKey}`, subEntry]);
      }
    }
  }
  if (!entries.length) return <EmptyState />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {entries.map(([key, count]) => (
        <article key={key} className="rounded-xl border p-4">
          <p className="text-sm font-medium capitalize text-muted-foreground">
            {key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2")}
          </p>
          <p className="mt-1 text-2xl font-semibold">{count}</p>
        </article>
      ))}
    </div>
  );
}
