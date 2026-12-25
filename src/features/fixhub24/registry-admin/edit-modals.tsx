import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "../shared";
import type { Category, Command, DemoState, Persona } from "../demo-model";
import { categoryLabel } from "../demo-copy";
import type { Locale } from "../locales";
import type { Names } from "../location-model";
import type { LocationKey } from "../location-copy";
import type { FieldOption } from "./fields";
import type { RecordRow } from "./model";

type PendingAction = { type: Command["type"]; payload: Record<string, unknown> } | null;

export function RegistryAdminModals({
  edit,
  setEdit,
  editingKind,
  locale,
  t,
  patch,
  field,
  selectField,
  checks,
  cityOptions,
  serviceOptions,
  state,
  reason,
  setReason,
  error,
  busy,
  onSave,
  pending,
  setPending,
  onConfirm,
}: {
  edit: RecordRow | null;
  setEdit: (value: RecordRow | null) => void;
  editingKind: string;
  locale: Locale;
  t: (k: LocationKey) => string;
  patch: (key: string, value: unknown) => void;
  field: (key: string, label: LocationKey, value: unknown, type?: string) => ReactNode;
  selectField: (
    key: string,
    label: LocationKey,
    value: unknown,
    options: FieldOption[],
  ) => ReactNode;
  checks: (key: string, label: LocationKey, values: unknown, options: FieldOption[]) => ReactNode;
  cityOptions: FieldOption[];
  serviceOptions: FieldOption[];
  state: DemoState;
  reason: string;
  setReason: (value: string) => void;
  error: string;
  busy: boolean;
  onSave: () => void;
  pending: PendingAction;
  setPending: (value: PendingAction) => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <Modal
        open={Boolean(edit)}
        onOpenChange={(open) => {
          if (!open) setEdit(null);
        }}
        title={t("edit")}
        description={t("safeDelete")}
      >
        {edit && (
          <div className="space-y-4">
            {field("id", "id", edit.id)}
            {editingKind === "registry" && edit.names && (
              <>
                {(["en-IN", "te-IN"] as const).map((lang) => (
                  <label className="form-label block" key={lang}>
                    {t(lang === "en-IN" ? "english" : "telugu")}
                    <input
                      maxLength={120}
                      className="form-input mt-2"
                      value={edit.names?.[lang] ?? ""}
                      onChange={(e) => patch("names", { ...edit.names, [lang]: e.target.value })}
                    />
                  </label>
                ))}
              </>
            )}
            {editingKind === "registry" && (
              <>
                {"status" in edit &&
                  selectField(
                    "status",
                    "status",
                    edit["status"],
                    (["active", "paused", "coming-soon", "archived"] as const).map((v) => ({
                      value: v,
                      label: t(v === "coming-soon" ? "comingSoon" : v),
                    })),
                  )}
                {"archived" in edit && (
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      className="size-5"
                      type="checkbox"
                      checked={Boolean(edit["archived"])}
                      onChange={(e) => patch("archived", e.target.checked)}
                    />
                    {t("archived")}
                  </label>
                )}
                {"cityId" in edit && selectField("cityId", "city", edit["cityId"], cityOptions)}
                {"launch" in edit &&
                  selectField("launch", "status", edit["launch"], [
                    { value: "planned", label: t("planned") },
                    { value: "future-demo", label: t("future") },
                  ])}
                {"categoryId" in edit &&
                  selectField(
                    "categoryId",
                    "categories",
                    edit["categoryId"],
                    state.registry.categories.map((c) => ({
                      value: c.id,
                      label: c.names[locale],
                    })),
                  )}
                {"pricingCategory" in edit &&
                  selectField(
                    "pricingCategory",
                    "pricing",
                    edit["pricingCategory"],
                    (["electrician", "plumbing", "ac", "appliance"] as Category[]).map((c) => ({
                      value: c,
                      label: categoryLabel(c, locale),
                    })),
                  )}
                {"description" in edit &&
                  (["en-IN", "te-IN"] as const).map((lang) => (
                    <label className="form-label block" key={lang}>
                      {t("description")} · {lang}
                      <textarea
                        className="form-input mt-2"
                        maxLength={120}
                        value={String((edit["description"] as Names)[lang])}
                        onChange={(e) =>
                          patch("description", {
                            ...(edit["description"] as Names),
                            [lang]: e.target.value,
                          })
                        }
                      />
                    </label>
                  ))}
                {"cityIds" in edit && checks("cityIds", "cities", edit["cityIds"], cityOptions)}
                {"localityId" in edit &&
                  selectField(
                    "localityId",
                    "locality",
                    edit["localityId"],
                    state.registry.localities
                      .filter((l) => l.cityId === edit["cityId"])
                      .map((l) => ({ value: l.id, label: l.names[locale] })),
                  )}
                {"serviceIds" in edit &&
                  checks("serviceIds", "services", edit["serviceIds"], serviceOptions)}
                {"radiusKm" in edit && field("radiusKm", "radius", edit["radiusKm"], "number")}
                {"active" in edit && (
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={Boolean(edit["active"])}
                      onChange={(e) => patch("active", e.target.checked)}
                    />
                    {t("enabled")}
                  </label>
                )}
                {"center" in edit && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[0, 1].map((n) => (
                      <label key={n} className="form-label">
                        {t(n === 0 ? "lat" : "lng")} · PREVIEW
                        <input
                          className="form-input mt-2"
                          type="number"
                          step="0.000001"
                          value={String((edit["center"] as number[])[n])}
                          onChange={(e) => {
                            const c = [...(edit["center"] as number[])];
                            c[n] = Number(e.target.value);
                            patch("center", c);
                          }}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}
            {editingKind !== "registry" && field("name", "english", edit["name"])}
            {editingKind === "merchant" && (
              <>
                {selectField(
                  "status",
                  "status",
                  edit["status"],
                  (["active", "pending", "suspended", "unavailable"] as const).map((v) => ({
                    value: v,
                    label: t(v),
                  })),
                )}
                {selectField(
                  "verification",
                  "verification",
                  edit["verification"],
                  (["approved", "pending", "rejected", "suspended"] as const).map((v) => ({
                    value: v,
                    label: t(v),
                  })),
                )}
                {field("capacity", "capacity", edit["capacity"], "number")}
                {field("hours", "hours", edit["hours"])}
                {checks("cityIds", "cities", edit["cityIds"], cityOptions)}
                {checks(
                  "zones",
                  "locality",
                  edit["zones"],
                  state.registry.localities
                    .filter((l) => (edit["cityIds"] as string[]).includes(l.cityId))
                    .map((l) => ({ value: l.names["en-IN"], label: l.names[locale] })),
                )}
                {checks(
                  "skills",
                  "categories",
                  edit["skills"],
                  (["electrician", "plumbing", "ac", "appliance"] as Category[]).map((c) => ({
                    value: c,
                    label: categoryLabel(c, locale),
                  })),
                )}
                {checks("serviceIds", "services", edit["serviceIds"], serviceOptions)}
                {field("travelRadiusKm", "radius", edit["travelRadiusKm"], "number")}
                <label className="form-label block">
                  {t("workDays")}
                  <input
                    className="form-input mt-2"
                    value={(edit["workDays"] as number[]).join(",")}
                    onChange={(e) => patch("workDays", e.target.value.split(",").map(Number))}
                  />
                </label>
                <label className="form-label block">
                  {t("blackouts")}
                  <input
                    className="form-input mt-2"
                    value={(edit["blackouts"] as string[]).join(",")}
                    onChange={(e) =>
                      patch(
                        "blackouts",
                        e.target.value ? e.target.value.split(",").map((v) => v.trim()) : [],
                      )
                    }
                  />
                </label>
              </>
            )}
            {editingKind === "person" && (
              <>
                {selectField(
                  "role",
                  "role",
                  edit["role"],
                  (
                    [
                      "customer",
                      "merchant",
                      "technician",
                      "operations",
                      "admin",
                    ] as Persona["role"][]
                  ).map((role) => ({
                    value: role,
                    label:
                      locale === "te-IN"
                        ? {
                            customer: "కస్టమర్",
                            merchant: "వ్యాపారి",
                            technician: "నిపుణుడు",
                            operations: "నిర్వహణ",
                            admin: "అడ్మిన్",
                          }[role]
                        : role,
                  })),
                )}
                {selectField("merchantId", "merchants", edit["merchantId"], [
                  { value: "", label: "—" },
                  ...state.merchants.map((m) => ({ value: m.id, label: m.name })),
                ])}
                {(["deactivated", "unavailable"] as const).map((key) => (
                  <label key={key} className="flex min-h-11 items-center gap-3">
                    <input
                      className="size-5"
                      type="checkbox"
                      checked={Boolean(edit[key])}
                      onChange={(e) => patch(key, e.target.checked)}
                    />
                    {t(key)}
                  </label>
                ))}
              </>
            )}
            <label className="form-label block">
              {t("reason")}
              <textarea
                className="form-input mt-2"
                value={reason}
                maxLength={300}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button disabled={busy} onClick={onSave}>
              {t("saveChanges")}
            </Button>
          </div>
        )}
      </Modal>
      <Modal
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={t("changes")}
        description={t("safeDelete")}
      >
        <p className="mb-4">{t("fixture")}</p>
        <Button disabled={busy} onClick={onConfirm}>
          {t("confirm")}
        </Button>
        <Button variant="ghost" onClick={() => setPending(null)}>
          {t("cancel")}
        </Button>
        {error && (
          <p role="alert" className="text-destructive mt-4">
            {error}
          </p>
        )}
      </Modal>
    </>
  );
}
