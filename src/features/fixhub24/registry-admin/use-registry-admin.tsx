import { useState } from "react";
import type { DemoStore } from "../demo-context";
import type { Command } from "../demo-model";
import type { Locale } from "../locales";
import { entitySchemas, type Entity } from "../location-model";
import {
  freshRegistryRecord,
  isAdminPageAllowed,
  normalizeAdminPage,
  toggledRegistryRecord,
  type RecordRow,
} from "./model";
import { AdminChecks, AdminField, AdminFilterSelect, AdminSelectField } from "./fields";
import { RegistryList } from "./registry-list";
import { lt, type LocationKey } from "../location-copy";

/**
 * All registry-admin local state and edit/confirm handlers. `store` is
 * null outside demo mode; the page fails closed in that case, so handlers
 * guard on it instead of assuming a demo store exists.
 */
export function useRegistryAdmin(
  store: DemoStore | null,
  locale: Locale,
  page: string,
  id?: string,
) {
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
  const admin = store?.persona?.role === "admin";
  const allowed = isAdminPageAllowed(store?.persona?.role, page);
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
  const cityOptions = (store?.state.registry.cities ?? []).map((c) => ({
    value: c.id,
    label: c.names[locale],
  }));
  const serviceOptions = (store?.state.registry.services ?? []).map((c) => ({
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
      firstLocalityId: store?.state.registry.localities[0]?.id ?? "",
      firstCategoryId: store?.state.registry.categories[0]?.id ?? "electrician",
    });
  }
  async function confirmAction() {
    if (!pending || !store) return;
    const r = await store.act(pending);
    if (r.ok) {
      setPending(null);
      setEdit(null);
      setError("");
    } else setError(t("validation"));
  }
  function requestSave() {
    if (!store || !edit || !reason.trim()) {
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
            reason: "PREVIEW undo previous edit",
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
    if (!store) return null;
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
              reason: "PREVIEW guarded deletion",
            },
          });
        }}
      />
    );
  }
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
  return {
    t,
    query,
    setQuery,
    city,
    setCity,
    merchant,
    setMerchant,
    category,
    setCategory,
    status,
    setStatus,
    from,
    setFrom,
    to,
    setTo,
    selected,
    setSelected,
    edit,
    setEdit,
    editingKind,
    reason,
    setReason,
    error,
    setError,
    pending,
    setPending,
    priceCity,
    setPriceCity,
    priceService,
    setPriceService,
    priceEdit,
    setPriceEdit,
    undo,
    setUndo,
    trackingFilter,
    setTrackingFilter,
    admin,
    allowed,
    currentPage,
    patch,
    field,
    selectField,
    checks,
    cityOptions,
    serviceOptions,
    start,
    confirmAction,
    requestSave,
    registryList,
    filter,
  };
}
