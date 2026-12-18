import { Button } from "@/components/ui/button";
import type { DemoState } from "../demo-model";
import type { LocationKey } from "../location-copy";
import type { StartEdit } from "./section-props";
import type { RecordRow } from "./model";

export function PeopleSection({
  state,
  currentPage,
  query,
  personaId,
  locale,
  t,
  onStart,
}: {
  state: DemoState;
  currentPage: string;
  query: string;
  personaId: string | undefined;
  locale: "en-IN" | "te-IN" | "hi-IN";
  t: (k: LocationKey) => string;
  onStart: StartEdit;
}) {
  const rows = state.personas.filter(
    (p) =>
      (currentPage === "users" ||
        p.role === (currentPage === "technicians" ? "technician" : "operations")) &&
      `${p.id} ${p.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Button
        onClick={() =>
          onStart("person", {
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
              disabled={p.id === personaId}
              variant="outline"
              onClick={() =>
                onStart("person", {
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
}
