import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { Category, DemoState } from "../demo-model";
import { placeLabel, offerState } from "../location-model";
import { lt, type LocationKey } from "../location-copy";
import { statusLabel, categoryLabel } from "../demo-copy";
import type { FieldOption } from "./fields";
import type { FilterRenderer, StartEdit } from "./section-props";
import type { RecordRow } from "./model";

export function MerchantsSection({
  state,
  id,
  query,
  city,
  setCity,
  category,
  setCategory,
  status,
  setStatus,
  cityOptions,
  admin,
  locale,
  t,
  filter,
  onStart,
}: {
  state: DemoState;
  id?: string;
  query: string;
  city: string;
  setCity: (value: string) => void;
  category: string;
  setCategory: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  cityOptions: FieldOption[];
  admin: boolean;
  locale: "en-IN" | "te-IN" | "hi-IN";
  t: (k: LocationKey) => string;
  filter: FilterRenderer;
  onStart: StartEdit;
}) {
  const rows = state.merchants.filter(
    (m) =>
      (!id || m.id === id) &&
      (!city || m.cityIds?.includes(city)) &&
      (!category || m.skills.includes(category as Category)) &&
      (!status || m.status === status) &&
      `${m.id} ${m.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        {filter("city", city, setCity, cityOptions)}
        {filter(
          "categories",
          category,
          setCategory,
          state.registry.categories.map((c) => ({ value: c.id, label: c.names[locale] })),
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
            onStart("merchant", {
              id: "",
              name: "PREVIEW ",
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
                  onStart("merchant", {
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
            {state.bookings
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
}
