import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import type { MessageKey } from "./locales";
import { PageTop } from "./shared";
import {
  ActionStatus,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Pagination,
  asRecord,
  dateTime,
  errorText,
  field,
  itemsOf,
  totalOf,
  useLoad,
  type ApiRecord,
} from "./real-shared";

const PAGE_LIMIT = 20;

/* ---------------- Notifications inbox + preferences ---------------- */

function isRead(item: ApiRecord): boolean {
  return item.read === true || Boolean(item.read_at ?? item.readAt);
}

export function NotificationsInbox() {
  const { t, locale } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const inboxHeadingRef = useRef<HTMLHeadingElement>(null);
  const { data, setData, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/notifications?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const items = itemsOf(data, "notifications");
  const pageUnread = items.filter((item) => !isRead(item));
  const reportedUnread = Number(asRecord(data).unreadCount);
  const unreadCount =
    Number.isFinite(reportedUnread) && reportedUnread >= pageUnread.length
      ? reportedUnread
      : pageUnread.length;
  const [markingAll, setMarkingAll] = useState(false);

  async function markRead(id: string) {
    setBusyId(id);
    setMessage("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setData({
        ...asRecord(data),
        unreadCount: Math.max(0, unreadCount - 1),
        items: items.map((item) => (field(item, "id") === id ? { ...item, read: true } : item)),
      });
      setMessage(t("savedData"));
      // The Mark-as-read button unmounts on success; keep keyboard/SR
      // focus in the inbox instead of dropping it to <body>.
      inboxHeadingRef.current?.focus();
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusyId("");
    }
  }

  /**
   * No bulk endpoint exists, so mark-all walks the unread list
   * (GET ?unreadOnly=true, max 100/page) and POSTs each read, bounded at
   * 500 notifications per click. Partial failure is reported honestly.
   */
  async function markAllRead() {
    setMarkingAll(true);
    setMessage("");
    setActionError("");
    try {
      let marked = 0;
      for (let page = 0; page < 5; page += 1) {
        const result = await apiRequest<unknown>(
          "/api/v1/notifications?limit=100&offset=0&unreadOnly=true",
        );
        const unread = itemsOf(result, "notifications").filter(
          (item) => !isRead(item) && field(item, "id"),
        );
        if (!unread.length) break;
        for (const item of unread) {
          await apiRequest(`/api/v1/notifications/${encodeURIComponent(field(item, "id"))}/read`, {
            method: "POST",
            body: JSON.stringify({}),
          });
          marked += 1;
        }
        if (unread.length < 100) break;
      }
      setMessage(marked ? t("allNotificationsRead") : t("savedData"));
      inboxHeadingRef.current?.focus();
      reload();
    } catch (cause) {
      setActionError(errorText(cause, t));
      reload();
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="notifications-inbox-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="notifications-inbox-title"
          ref={inboxHeadingRef}
          tabIndex={-1}
          className="text-lg font-semibold"
        >
          {t("notificationsInbox")}
          {unreadCount > 0 && (
            <span className="ml-2 rounded border px-2 py-0.5 text-xs font-medium">
              {unreadCount} {t("unread")}
            </span>
          )}
        </h2>
        <div className="flex flex-wrap gap-2">
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void markAllRead()}
              disabled={loading || markingAll}
            >
              {markingAll ? t("savingData") : t("markAllAsRead")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={reload} disabled={loading}>
            {t("refreshData")}
          </Button>
        </div>
      </div>
      <ActionStatus message={message} error={actionError} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noNotificationsReal" />
      ) : (
        <>
          <ul className="space-y-3">
            {items.map((item, index) => {
              const id = field(item, "id") || String(index);
              const read = isRead(item);
              return (
                <li key={id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="font-semibold">
                        {field(item, "title", "subject", "type", "category") || t("notifications")}
                      </h3>
                      {field(item, "body", "message", "description") && (
                        <p className="text-sm">{field(item, "body", "message", "description")}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {dateTime(item.created_at ?? item.createdAt, locale, "")}
                        {read ? "" : ` · ${t("unread")}`}
                      </p>
                    </div>
                    {!read && field(item, "id") && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busyId === id}
                        aria-label={
                          busyId === id
                            ? undefined
                            : `${t("markAsRead")}: ${field(item, "title", "subject", "type", "category") || t("notifications")}`
                        }
                        onClick={() => void markRead(id)}
                      >
                        {busyId === id ? t("savingData") : t("markAsRead")}
                      </Button>
                    )}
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
    </section>
  );
}

const preferenceChannels: { key: string; aliases: string[]; label: MessageKey }[] = [
  { key: "email", aliases: ["email", "emailEnabled", "email_enabled"], label: "prefEmail" },
  {
    key: "whatsapp",
    aliases: ["whatsapp", "whatsApp", "whatsappEnabled", "whatsapp_enabled"],
    label: "prefWhatsapp",
  },
  { key: "push", aliases: ["push", "pushEnabled", "push_enabled"], label: "prefPush" },
  { key: "sms", aliases: ["sms", "smsEnabled", "sms_enabled"], label: "prefSms" },
  { key: "inApp", aliases: ["inApp", "in_app", "inAppEnabled"], label: "prefInApp" },
];

export function NotificationPreferences() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(() =>
    apiRequest<unknown>("/api/v1/notification-preferences"),
  );
  const [values, setValues] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const wrapper = asRecord(data);
  const source = asRecord(wrapper.preferences ?? wrapper);
  const wrapped = Boolean(wrapper.preferences);
  const present = preferenceChannels
    .map((channel) => ({
      ...channel,
      fieldName: channel.aliases.find((alias) => typeof source[alias] === "boolean"),
    }))
    .filter((channel) => channel.fieldName);

  // Re-seed only when a fresh payload arrives (render-adjust pattern, no effect).
  const [seededFrom, setSeededFrom] = useState<unknown>(null);
  if (data && data !== seededFrom) {
    setSeededFrom(data);
    const next: Record<string, boolean> = {};
    for (const channel of present) next[channel.key] = source[channel.fieldName ?? ""] === true;
    setValues(next);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setActionError("");
    // The API reads a wrapped GET but accepts a flat, strict PUT body.
    const payload: Record<string, boolean> = {
      emailEnabled: values.email === true,
      whatsappEnabled: values.whatsapp === true,
    };
    void wrapped;
    try {
      await apiRequest("/api/v1/notification-preferences", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setMessage(t("prefsSaved"));
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="notification-prefs-title">
      <h2 id="notification-prefs-title" className="text-lg font-semibold">
        {t("notificationPrefsTitle")}
      </h2>
      <ActionStatus message={message} error={actionError} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !present.length ? (
        <EmptyState messageKey="featureUnavailable" />
      ) : (
        <form onSubmit={save} className="space-y-3" aria-busy={busy}>
          {present.map((channel) => (
            <label key={channel.key} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={values[channel.key] === true}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [channel.key]: event.target.checked }))
                }
              />
              {t(channel.label)}
            </label>
          ))}
          <Button type="submit" disabled={busy}>
            {busy ? t("savingData") : t("savePreferences")}
          </Button>
        </form>
      )}
    </section>
  );
}

export function NotificationsPanel() {
  return (
    <div className="space-y-8">
      <NotificationsInbox />
      <NotificationPreferences />
    </div>
  );
}

/* ---------------- Customer profile ---------------- */

export function CustomerProfileForm() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(() => apiRequest<unknown>("/api/v1/profile"));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const wrapper = asRecord(data);
  const profile = asRecord(wrapper.profile ?? wrapper.customer ?? wrapper);
  const nameField = ["displayName", "display_name", "name", "fullName"].find(
    (key) => key in profile,
  );
  const phoneField = ["phone", "phoneE164", "phone_e164", "contactPhone"].find(
    (key) => key in profile,
  );
  const email = field(profile, "email");

  // Re-seed only when a fresh payload arrives (render-adjust pattern, no effect).
  const [seededFrom, setSeededFrom] = useState<unknown>(null);
  if (data && data !== seededFrom) {
    setSeededFrom(data);
    setName(nameField ? field(profile, nameField) : "");
    setPhone(phoneField ? field(profile, phoneField) : "");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    // PATCH /api/v1/profile accepts only displayName and locale
    // (strict schema); phone is display-only here.
    if (!nameField) return;
    const payload = { displayName: name.trim() ? name.trim() : null };
    setBusy(true);
    setMessage("");
    setActionError("");
    try {
      await apiRequest("/api/v1/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setMessage(t("profileSaved"));
      reload();
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!nameField && !phoneField && !email) return <EmptyState messageKey="featureUnavailable" />;
  return (
    <form onSubmit={save} className="max-w-2xl space-y-4" aria-busy={busy}>
      <ActionStatus message={message} error={actionError} />
      {email && (
        <Field label={t("email")}>
          <input className="form-input" type="email" autoComplete="email" value={email} readOnly />
        </Field>
      )}
      {nameField && (
        <Field label={t("displayName")}>
          <input
            className="form-input"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      )}
      {phoneField && (
        <Field label={t("phone")}>
          <input
            className="form-input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={16}
            value={phone}
            readOnly
          />
        </Field>
      )}
      {nameField && (
        <Button type="submit" disabled={busy}>
          {busy ? t("savingData") : t("saveProfile")}
        </Button>
      )}
    </form>
  );
}

/* ---------------- Customer addresses CRUD ---------------- */

type AddressForm = { label: string; address: string; locality: string };
const blankAddress: AddressForm = { label: "", address: "", locality: "" };

export function CustomerAddresses({ startAdding = false }: { startAdding?: boolean }) {
  const { t } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/customer/addresses?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const items = itemsOf(data, "addresses");
  const [form, setForm] = useState<AddressForm>(blankAddress);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const [prevStartAdding, setPrevStartAdding] = useState(startAdding);
  if (startAdding !== prevStartAdding) {
    setPrevStartAdding(startAdding);
    if (startAdding) setForm(blankAddress);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setActionError("");
    const payload = {
      label: form.label.trim(),
      address: form.address.trim(),
      locality: form.locality.trim(),
    };
    try {
      if (editingId) {
        await apiRequest(`/api/v1/customer/addresses/${encodeURIComponent(editingId)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest("/api/v1/customer/addresses", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setForm(blankAddress);
      setEditingId(null);
      setMessage(t("addressSaved"));
      reload();
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setMessage("");
    setActionError("");
    try {
      await apiRequest(`/api/v1/customer/addresses/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setConfirmDeleteId(null);
      if (editingId === id) {
        setEditingId(null);
        setForm(blankAddress);
      }
      setMessage(t("addressDeleted"));
      reload();
    } catch (cause) {
      setActionError(errorText(cause, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTop title={t("addressesTitle")} />
      <ActionStatus message={message} error={actionError} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noAddressesReal" />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {items.map((item) => {
              const id = field(item, "id");
              return (
                <li key={id} className="space-y-2 rounded-xl border p-4">
                  <h2 className="font-semibold">{field(item, "label")}</h2>
                  <p className="text-sm">{field(item, "address", "address_text")}</p>
                  <p className="text-sm text-muted-foreground">{field(item, "locality")}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      aria-label={`${t("editAddress")}: ${field(item, "label")}`}
                      onClick={() => {
                        setEditingId(id);
                        setForm({
                          label: field(item, "label"),
                          address: field(item, "address", "address_text"),
                          locality: field(item, "locality"),
                        });
                      }}
                    >
                      {t("editAddress")}
                    </Button>
                    {confirmDeleteId === id ? (
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={busy}
                        aria-label={
                          busy ? undefined : `${t("confirmDelete")}: ${field(item, "label")}`
                        }
                        onClick={() => void remove(id)}
                      >
                        {busy ? t("savingData") : t("confirmDelete")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`${t("deleteAddress")}: ${field(item, "label")}`}
                        onClick={() => setConfirmDeleteId(id)}
                      >
                        {t("deleteAddress")}
                      </Button>
                    )}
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
        aria-busy={busy}
        aria-label={editingId ? t("editAddress") : t("addAddress")}
      >
        <h2 className="text-lg font-semibold">{editingId ? t("editAddress") : t("addAddress")}</h2>
        <Field label={t("addressLabelField")}>
          <input
            className="form-input"
            required
            maxLength={40}
            value={form.label}
            onChange={(event) => setForm({ ...form, label: event.target.value })}
          />
        </Field>
        <Field label={t("addressTextField")}>
          <textarea
            className="form-input"
            required
            minLength={5}
            maxLength={500}
            rows={3}
            value={form.address}
            onChange={(event) => setForm({ ...form, address: event.target.value })}
          />
        </Field>
        <Field label={t("localityField")}>
          <input
            className="form-input"
            required
            minLength={2}
            maxLength={120}
            value={form.locality}
            onChange={(event) => setForm({ ...form, locality: event.target.value })}
          />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? t("savingData") : t("saveAddress")}
          </Button>
          {editingId && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setEditingId(null);
                setForm(blankAddress);
              }}
            >
              {t("close")}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
