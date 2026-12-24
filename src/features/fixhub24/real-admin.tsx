import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import { PageTop } from "./shared";
import {
  ActionStatus,
  CountCards,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Pagination,
  categoryLabel,
  dateTime,
  errorText,
  field,
  itemsOf,
  totalOf,
  useLoad,
  type ApiRecord,
} from "./real-shared";

const PAGE_LIMIT = 20;

function useAction() {
  const { t } = useFixHub24();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusyId(id);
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
      setBusyId("");
    }
  }
  return { message, error, busyId, run };
}

/* ---------------- Overview counts ---------------- */

export function AdminOverview() {
  const { t } = useFixHub24();
  const { data, loading, error, reload } = useLoad(async () => {
    const endpoints: [string, string][] = [
      ["applications", "/api/v1/admin/merchant-applications?limit=1&offset=0"],
      ["bookings", "/api/v1/admin/bookings?limit=1&offset=0"],
      ["merchants", "/api/v1/admin/merchants?limit=1&offset=0"],
      ["disputes", "/api/v1/admin/disputes?limit=1&offset=0"],
    ];
    const counts: Record<string, number> = {};
    let failures = 0;
    for (const [key, path] of endpoints) {
      try {
        const result = await apiRequest<unknown>(path);
        counts[key] = totalOf(result, itemsOf(result).length);
      } catch {
        failures += 1;
      }
    }
    if (failures === endpoints.length) throw new Error(t("featureUnavailable"));
    return counts;
  });
  return (
    <section className="space-y-5">
      <PageTop title={t("overview")} desc={t("adminOverviewDesc")} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <CountCards value={data} />
      )}
      <nav aria-label={t("operations")} className="flex flex-wrap gap-3">
        {(
          [
            ["/admin/verification", "verificationCenter"],
            ["/admin/bookings", "bookings"],
            ["/admin/merchants", "merchants"],
            ["/admin/audit", "audit"],
            ["/admin/access/roles", "rolesTitle"],
          ] as const
        ).map(([to, key]) => (
          <Button key={to} asChild variant="outline">
            <Link to={to}>{t(key)}</Link>
          </Button>
        ))}
      </nav>
    </section>
  );
}

/* ---------------- Merchant applications queue ---------------- */

export function AdminApplications() {
  const { t, locale } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const action = useAction();
  const { data, loading, error, reload } = useLoad(
    () =>
      apiRequest<unknown>(
        `/api/v1/admin/merchant-applications?limit=${PAGE_LIMIT}&offset=${offset}${
          status ? `&status=${encodeURIComponent(status)}` : ""
        }`,
      ),
    [offset, status],
  );
  const items = itemsOf(data, "applications");

  async function decide(item: ApiRecord, decision: "approve" | "reject") {
    const id = field(item, "id");
    const note = (notes[id] ?? "").trim();
    const ok = await action.run(
      id,
      () =>
        apiRequest(`/api/v1/admin/merchant-applications/${encodeURIComponent(id)}/decision`, {
          method: "POST",
          body: JSON.stringify({ decision, note }),
        }),
      t("decisionSaved"),
    );
    if (ok) reload();
  }

  return (
    <section className="space-y-5">
      <PageTop title={t("applicationsQueue")} />
      <Field label={t("status")}>
        <select
          className="form-input max-w-xs"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setOffset(0);
          }}
        >
          <option value="pending">{t("pending")}</option>
          <option value="approved">{t("approved")}</option>
          <option value="rejected">{t("rejected")}</option>
          <option value="withdrawn">{t("applicationWithdrawn")}</option>
          <option value="">{t("overview")}</option>
        </select>
      </Field>
      <ActionStatus message={action.message} error={action.error} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noApplications" />
      ) : (
        <>
          <div className="space-y-4">
            {items.map((item) => {
              const id = field(item, "id");
              const categories = Array.isArray(item.service_categories)
                ? item.service_categories.filter(
                    (value): value is string => typeof value === "string",
                  )
                : Array.isArray(item.serviceCategories)
                  ? item.serviceCategories.filter(
                      (value): value is string => typeof value === "string",
                    )
                  : [];
              const itemStatus = field(item, "status");
              return (
                <article key={id} className="space-y-3 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">
                      {field(item, "business_name", "businessName")}
                    </h2>
                    <span className="status" data-status={itemStatus}>
                      {itemStatus}
                    </span>
                  </div>
                  <dl className="grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">{t("localityField")}</dt>
                      <dd>{field(item, "locality")}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("phone")}</dt>
                      <dd>{field(item, "contact_phone", "contactPhone") || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("serviceCategoriesField")}</dt>
                      <dd>{categories.map((category) => categoryLabel(category, t)).join(", ")}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("timeLabel")}</dt>
                      <dd>{dateTime(item.created_at ?? item.createdAt, locale, "—")}</dd>
                    </div>
                  </dl>
                  {itemStatus === "pending" && (
                    <div className="space-y-3">
                      <Field label={t("rejectionReason")}>
                        <input
                          className="form-input"
                          aria-label={`${t("rejectionReason")}: ${field(item, "business_name", "businessName")}`}
                          maxLength={2000}
                          value={notes[id] ?? ""}
                          onChange={(event) =>
                            setNotes((current) => ({ ...current, [id]: event.target.value }))
                          }
                        />
                      </Field>
                      <div className="flex flex-wrap gap-3">
                        <Button
                          type="button"
                          disabled={action.busyId === id}
                          aria-label={
                            action.busyId === id
                              ? undefined
                              : `${t("approveLabel")}: ${field(item, "business_name", "businessName")}`
                          }
                          onClick={() => void decide(item, "approve")}
                        >
                          {action.busyId === id ? t("savingData") : t("approveLabel")}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={action.busyId === id || (notes[id] ?? "").trim().length < 5}
                          aria-label={`${t("rejectLabel")}: ${field(item, "business_name", "businessName")}`}
                          onClick={() => void decide(item, "reject")}
                        >
                          {t("rejectLabel")}
                        </Button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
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

/* ---------------- Merchants list + verification ---------------- */

export function AdminMerchants({ as }: { as?: "h2" } = {}) {
  const { t } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const action = useAction();
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/admin/merchants?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const items = itemsOf(data, "merchants");

  async function setVerification(item: ApiRecord, verificationStatus: string) {
    const id = field(item, "id", "subject_id", "subjectId", "merchant_id", "merchantId");
    const ok = await action.run(
      id,
      () =>
        apiRequest(`/api/v1/admin/merchants/${encodeURIComponent(id)}/verification`, {
          method: "POST",
          body: JSON.stringify({ verificationStatus, note: "" }),
        }),
      t("verificationSaved"),
    );
    if (ok) reload();
  }

  return (
    <section className="space-y-5">
      <PageTop title={t("merchantsListTitle")} as={as} />
      <ActionStatus message={action.message} error={action.error} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noMerchants" />
      ) : (
        <>
          <div className="space-y-4">
            {items.map((item, index) => {
              const id = field(item, "id", "subject_id", "subjectId") || String(index);
              const verification = field(
                item,
                "verification_status",
                "verificationStatus",
                "status",
              );
              const accepting = item.accepting_jobs ?? item.acceptingJobs ?? item.accepting;
              return (
                <article key={id} className="space-y-3 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">
                      {field(item, "business_name", "businessName", "name") || id}
                    </h2>
                    <span className="status" data-status={verification}>
                      {verification}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {field(item, "locality")} · {t("acceptingJobs")}:{" "}
                    {accepting === true ? t("activeLabel") : t("inactiveLabel")}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {verification !== "suspended" && (
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={action.busyId === id}
                        aria-label={
                          action.busyId === id
                            ? undefined
                            : `${t("suspendMerchant")}: ${field(item, "business_name", "businessName", "name")}`
                        }
                        onClick={() => void setVerification(item, "suspended")}
                      >
                        {action.busyId === id ? t("savingData") : t("suspendMerchant")}
                      </Button>
                    )}
                    {verification !== "verified" && (
                      <Button
                        type="button"
                        disabled={action.busyId === id}
                        aria-label={
                          action.busyId === id
                            ? undefined
                            : `${t("reinstateMerchant")}: ${field(item, "business_name", "businessName", "name")}`
                        }
                        onClick={() => void setVerification(item, "verified")}
                      >
                        {action.busyId === id ? t("savingData") : t("reinstateMerchant")}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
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

/* ---------------- Roles ---------------- */

export function AdminRoles() {
  const { t } = useFixHub24();
  const [subjectId, setSubjectId] = useState("");
  const [role, setRole] = useState("technician");
  const action = useAction();

  async function submit(event: FormEvent, kind: "grant" | "revoke") {
    event.preventDefault();
    await action.run(
      kind,
      () =>
        apiRequest(`/api/v1/admin/roles/${kind}`, {
          method: "POST",
          body: JSON.stringify({ subjectId: subjectId.trim(), role }),
        }),
      t("roleSaved"),
    );
  }

  return (
    <section className="space-y-5">
      <PageTop title={t("rolesTitle")} />
      <ActionStatus message={action.message} error={action.error} />
      <form
        className="max-w-2xl space-y-4 rounded-xl border p-4"
        onSubmit={(event) => void submit(event, "grant")}
        aria-busy={Boolean(action.busyId)}
      >
        <Field label={t("subjectIdField")}>
          <input
            className="form-input"
            required
            autoComplete="off"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
          />
        </Field>
        <Field label={t("roleField")}>
          <select
            className="form-input"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            {["customer", "merchant", "technician", "support", "admin"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={Boolean(action.busyId)}>
            {action.busyId === "grant" ? t("savingData") : t("grantRole")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={Boolean(action.busyId) || !subjectId.trim()}
            onClick={(event) => void submit(event, "revoke")}
          >
            {action.busyId === "revoke" ? t("savingData") : t("revokeRole")}
          </Button>
        </div>
      </form>
    </section>
  );
}

/* ---------------- Audit log ---------------- */

export function AdminAuditLog() {
  const { t, locale } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/admin/audit-log?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const items = itemsOf(data, "entries");
  return (
    <section className="space-y-5">
      <PageTop title={t("audit")} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noAuditRecords" />
      ) : (
        <>
          <div
            className="overflow-x-auto rounded-xl border"
            tabIndex={0}
            role="region"
            aria-label={t("audit")}
          >
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">{t("audit")}</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="p-3">
                    {t("timeLabel")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("actorLabel")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("actionLabel")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("entityLabel")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={field(item, "id") || index} className="border-b last:border-0">
                    <td className="p-3">
                      {dateTime(item.created_at ?? item.createdAt, locale, "—")}
                    </td>
                    <td className="p-3">
                      {field(item, "actor_role", "actorRole")} ·{" "}
                      {field(item, "actor_id", "actorId")}
                    </td>
                    <td className="p-3">{field(item, "action")}</td>
                    <td className="p-3">
                      {field(item, "entity_type", "entityType")} ·{" "}
                      {field(item, "entity_id", "entityId")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

/* ---------------- Bookings / dispatch ---------------- */

export function AdminBookings({ exceptionsOnly = false }: { exceptionsOnly?: boolean }) {
  const { t, locale } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useLoad(
    () => apiRequest<unknown>(`/api/v1/admin/bookings?limit=${PAGE_LIMIT}&offset=${offset}`),
    [offset],
  );
  const all = itemsOf(data, "bookings");
  const items = exceptionsOnly
    ? all.filter((item) =>
        ["disputed", "cancelled", "requested", "offered"].includes(field(item, "status")),
      )
    : all;
  return (
    <section className="space-y-5">
      <PageTop title={t("bookingsDispatchTitle")} />
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={reload} disabled={loading}>
          {t("refreshData")}
        </Button>
      </div>
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noAdminBookings" />
      ) : (
        <>
          <div
            className="overflow-x-auto rounded-xl border"
            tabIndex={0}
            role="region"
            aria-label={t("bookingsDispatchTitle")}
          >
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">{t("bookingsDispatchTitle")}</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="p-3">
                    {t("serviceLabel")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("status")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("merchant")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("localityField")}
                  </th>
                  <th scope="col" className="p-3">
                    {t("scheduledTime")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={field(item, "id") || index} className="border-b last:border-0">
                    <td className="p-3">
                      {field(item, "service_name", "serviceName", "service") || field(item, "id")}
                    </td>
                    <td className="p-3">
                      <span className="status" data-status={field(item, "status")}>
                        {field(item, "status")}
                      </span>
                    </td>
                    <td className="p-3">
                      {field(item, "business_name", "businessName", "merchant_name") || "—"}
                    </td>
                    <td className="p-3">{field(item, "locality") || "—"}</td>
                    <td className="p-3">
                      {dateTime(
                        item.scheduled_at ?? item.scheduledAt ?? item.created_at,
                        locale,
                        t("timeNotConfirmed"),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            offset={offset}
            limit={PAGE_LIMIT}
            total={totalOf(data, all.length)}
            onChange={setOffset}
          />
        </>
      )}
    </section>
  );
}

/* ---------------- Disputes ---------------- */

export function AdminDisputes() {
  const { t, locale } = useFixHub24();
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { decision: string; resolution: string }>>(
    {},
  );
  const action = useAction();
  const { data, loading, error, reload } = useLoad(
    () =>
      apiRequest<unknown>(
        `/api/v1/admin/disputes?limit=${PAGE_LIMIT}&offset=${offset}${
          status ? `&status=${encodeURIComponent(status)}` : ""
        }`,
      ),
    [offset, status],
  );
  const items = itemsOf(data, "disputes");

  async function resolve(item: ApiRecord) {
    const id = field(item, "id");
    const draft = drafts[id] ?? { decision: "in_review", resolution: "" };
    const ok = await action.run(
      id,
      () =>
        apiRequest(`/api/v1/admin/disputes/${encodeURIComponent(id)}/resolution`, {
          method: "POST",
          body: JSON.stringify({
            decision: draft.decision,
            resolution: draft.resolution.trim(),
          }),
        }),
      t("disputeSaved"),
    );
    if (ok) reload();
  }

  return (
    <section className="space-y-5">
      <PageTop title={t("disputesTitle")} />
      <Field label={t("status")}>
        <select
          className="form-input max-w-xs"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">{t("overview")}</option>
          <option value="open">open</option>
          <option value="in_review">in_review</option>
          <option value="resolved">resolved</option>
          <option value="rejected">rejected</option>
        </select>
      </Field>
      <ActionStatus message={action.message} error={action.error} />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState messageKey="noDisputes" />
      ) : (
        <>
          <div className="space-y-4">
            {items.map((item) => {
              const id = field(item, "id");
              const itemStatus = field(item, "status");
              const draft = drafts[id] ?? { decision: "in_review", resolution: "" };
              const open = ["open", "in_review"].includes(itemStatus);
              return (
                <article key={id} className="space-y-3 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold">
                      {field(item, "category") || t("disputesTitle")}
                    </h2>
                    <span className="status" data-status={itemStatus}>
                      {itemStatus}
                    </span>
                  </div>
                  <p className="text-sm">{field(item, "description")}</p>
                  <p className="text-xs text-muted-foreground">
                    {field(item, "raised_by_role", "raisedByRole")} ·{" "}
                    {dateTime(item.created_at ?? item.createdAt, locale, "—")} ·{" "}
                    {field(item, "booking_id", "bookingId")}
                  </p>
                  {field(item, "resolution") && (
                    <p className="text-sm">{field(item, "resolution")}</p>
                  )}
                  {open && (
                    <div className="space-y-3">
                      <Field label={t("decisionField")}>
                        <select
                          className="form-input max-w-xs"
                          value={draft.decision}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [id]: { ...draft, decision: event.target.value },
                            }))
                          }
                        >
                          <option value="in_review">in_review</option>
                          <option value="resolved">resolved</option>
                          <option value="rejected">rejected</option>
                        </select>
                      </Field>
                      <Field label={t("resolutionNote")}>
                        <textarea
                          className="form-input"
                          rows={3}
                          maxLength={2000}
                          value={draft.resolution}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [id]: { ...draft, resolution: event.target.value },
                            }))
                          }
                        />
                      </Field>
                      <Button
                        type="button"
                        disabled={
                          action.busyId === id ||
                          (draft.decision !== "in_review" && draft.resolution.trim().length < 5)
                        }
                        onClick={() => void resolve(item)}
                      >
                        {action.busyId === id ? t("savingData") : t("resolveDispute")}
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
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
