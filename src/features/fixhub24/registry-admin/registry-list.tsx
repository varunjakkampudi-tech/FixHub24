import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { Entity } from "../location-model";
import { lt, type LocationKey } from "../location-copy";
import type { RecordRow } from "./model";

export function RegistryList({
  which,
  records,
  query,
  admin,
  locale,
  t,
  cityName,
  onNew,
  onEdit,
  onToggle,
  onDelete,
}: {
  which: Entity;
  records: RecordRow[];
  query: string;
  admin: boolean;
  locale: string;
  t: (k: LocationKey) => string;
  cityName: (id: string) => string | undefined;
  onNew: (which: Entity) => void;
  onEdit: (record: RecordRow, which: Entity) => void;
  onToggle: (record: RecordRow, which: Entity) => void;
  onDelete: (record: RecordRow, which: Entity) => void;
}) {
  const rows = records.filter((r) =>
    `${r.id} ${JSON.stringify(r.names ?? "")}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap justify-between gap-3">
        <h2>
          {which === "localities"
            ? t("locality")
            : which === "areas"
              ? t("radius")
              : t(which as LocationKey)}
        </h2>
        {admin && <Button onClick={() => onNew(which)}>{t("new")}</Button>}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        {rows.map((r) => (
          <article className="service-card !p-4" key={r.id}>
            <h3>{r.names?.[locale as "en-IN" | "te-IN" | "hi-IN"] ?? r.id}</h3>
            <p className="text-xs break-words">
              {r.id} ·{" "}
              {r["status"]
                ? lt(
                    r["status"] === "active"
                      ? "active"
                      : r["status"] === "paused"
                        ? "paused"
                        : r["status"] === "archived"
                          ? "archived"
                          : "comingSoon",
                    locale,
                  )
                : r["archived"]
                  ? t("archived")
                  : t("active")}
            </p>
            {which === "cities" && (
              <div>
                <p>{t(r["launch"] === "planned" ? "planned" : "future")}</p>
                <Button asChild variant="outline">
                  <Link to="/admin/cities/$id" params={{ id: r.id }}>
                    {t("details")}
                  </Link>
                </Button>
              </div>
            )}
            {which === "services" && (
              <p>{(r["cityIds"] as string[]).map((id) => cityName(id)).join(" · ")}</p>
            )}
            {which === "areas" && <p>{Number(r["radiusKm"])} km · PREVIEW</p>}
            {admin && (
              <div className="flex flex-wrap gap-2 mt-3">
                <Button variant="outline" onClick={() => onEdit(r, which)}>
                  {t("edit")}
                </Button>
                <Button variant="outline" onClick={() => onToggle(r, which)}>
                  {r["status"] === "paused" || r["archived"] ? t("restore") : t("archive")}
                </Button>
                <Button variant="ghost" onClick={() => onDelete(r, which)}>
                  {t("delete")}
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
      {rows.length === 0 && <p>{t("noData")}</p>}
    </section>
  );
}
