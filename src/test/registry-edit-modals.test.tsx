import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    className,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
  }) => (
    <a href={typeof to === "string" ? to : "#"} className={className}>
      {children}
    </a>
  ),
  useRouterState: () => "/admin",
  useNavigate: () => vi.fn(),
}));

import { FixHub24Provider } from "@/features/fixhub24/context";
import { seed } from "@/features/fixhub24/demo-model";
import { lt, type LocationKey } from "@/features/fixhub24/location-copy";
import type { Locale } from "@/features/fixhub24/locales";
import { RegistryAdminModals } from "@/features/fixhub24/registry-admin/edit-modals";
import {
  AdminChecks,
  AdminField,
  AdminSelectField,
} from "@/features/fixhub24/registry-admin/fields";
import type { RecordRow } from "@/features/fixhub24/registry-admin/model";

const state = seed(Date.parse("2026-12-18T09:00:00Z"));
const cityOptions = state.registry.cities.map((c) => ({ value: c.id, label: c.names["en-IN"] }));
const serviceOptions = state.registry.services.map((s) => ({
  value: s.id,
  label: s.names["en-IN"],
}));

/**
 * Stateful harness mirroring useRegistryAdmin's wiring (patch/field/
 * selectField/checks over the real Admin* field components) so edits are
 * asserted through the rendered form, not through mock call counts alone.
 */
function Harness({
  initialEdit,
  editingKind,
  locale = "en-IN",
  error = "",
  busy = false,
  initialPending = null,
  onSave = () => {},
  onConfirm = () => {},
}: {
  initialEdit: RecordRow | null;
  editingKind: string;
  locale?: Locale;
  error?: string;
  busy?: boolean;
  initialPending?: { type: "registry"; payload: Record<string, unknown> } | null;
  onSave?: () => void;
  onConfirm?: () => void;
}) {
  const [edit, setEdit] = useState<RecordRow | null>(initialEdit);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<{
    type: "registry";
    payload: Record<string, unknown>;
  } | null>(initialPending);
  const t = (k: LocationKey) => lt(k, locale);
  const patch = (key: string, value: unknown) =>
    setEdit((old) => (old ? { ...old, [key]: value } : old));
  return (
    <FixHub24Provider>
      <RegistryAdminModals
        edit={edit}
        setEdit={setEdit}
        editingKind={editingKind}
        locale={locale}
        t={t}
        patch={patch}
        field={(key, label, value, type = "text") => (
          <AdminField fieldKey={key} label={t(label)} value={value} type={type} patch={patch} />
        )}
        selectField={(key, label, value, options) => (
          <AdminSelectField
            fieldKey={key}
            label={t(label)}
            value={value}
            options={options}
            patch={patch}
          />
        )}
        checks={(key, label, values, options) => (
          <AdminChecks
            fieldKey={key}
            label={t(label)}
            values={values}
            options={options}
            patch={patch}
          />
        )}
        cityOptions={cityOptions}
        serviceOptions={serviceOptions}
        state={state}
        reason={reason}
        setReason={setReason}
        error={error}
        busy={busy}
        onSave={onSave}
        pending={pending}
        setPending={(value) => setPending(value as typeof pending)}
        onConfirm={onConfirm}
      />
    </FixHub24Provider>
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe("registry edit modal", () => {
  it("edits every registry field kind and saves with a reason", () => {
    const onSave = vi.fn();
    render(
      <Harness
        editingKind="registry"
        onSave={onSave}
        error="Check required fields and references. Nothing was saved."
        initialEdit={{
          id: "sample-service",
          names: { "en-IN": "Preview service", "te-IN": "ప్రివ్యూ సేవ", "hi-IN": "" },
          status: "active",
          archived: false,
          cityId: "tanuku",
          launch: "planned",
          categoryId: "electrician",
          pricingCategory: "electrician",
          description: { "en-IN": "Preview description", "te-IN": "ప్రివ్యూ వివరణ", "hi-IN": "" },
          cityIds: ["tanuku"],
          localityId: "tanuku-center",
          serviceIds: ["electrician"],
          radiusKm: 3,
          active: true,
          center: [16.75, 81.68],
        }}
      />,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(/stable preview id/i)).toHaveValue("sample-service");
    expect(screen.getByRole("alert")).toHaveTextContent(/nothing was saved/i);

    fireEvent.change(screen.getByLabelText(/english name/i), {
      target: { value: "Renamed preview service" },
    });
    fireEvent.change(screen.getByLabelText(/telugu name/i), {
      target: { value: "మార్చిన ప్రివ్యూ సేవ" },
    });
    // Two selects share the "Status" label: record status and launch stage.
    const [statusSelect, launchSelect] = screen.getAllByLabelText(/^status$/i);
    fireEvent.change(statusSelect!, { target: { value: "paused" } });
    fireEvent.change(launchSelect!, { target: { value: "future-demo" } });
    expect(statusSelect).toHaveValue("paused");
    expect(launchSelect).toHaveValue("future-demo");

    fireEvent.click(screen.getByRole("checkbox", { name: /^archived$/i }));
    expect(screen.getByRole("checkbox", { name: /^archived$/i })).toBeChecked();

    fireEvent.change(screen.getByLabelText(/^city$/i), { target: { value: "eluru" } });
    fireEvent.change(screen.getByLabelText(/^categories$/i), { target: { value: "plumbing" } });
    fireEvent.change(screen.getByLabelText(/^pricing$/i), { target: { value: "ac" } });
    expect(screen.getByLabelText(/^city$/i)).toHaveValue("eluru");
    expect(screen.getByLabelText(/^categories$/i)).toHaveValue("plumbing");
    expect(screen.getByLabelText(/^pricing$/i)).toHaveValue("ac");

    fireEvent.change(screen.getByLabelText(/description · en-in/i), {
      target: { value: "Updated preview description" },
    });
    fireEvent.change(screen.getByLabelText(/description · te-in/i), {
      target: { value: "నవీకరించిన వివరణ" },
    });
    expect(screen.getByLabelText(/description · en-in/i)).toHaveValue("Updated preview description");

    // City/service coverage checklists add and remove entries.
    fireEvent.click(screen.getByRole("checkbox", { name: /^eluru$/i }));
    expect(screen.getByRole("checkbox", { name: /^eluru$/i })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /^tanuku$/i }));
    expect(screen.getByRole("checkbox", { name: /^tanuku$/i })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /^plumbing$/i }));
    expect(screen.getByRole("checkbox", { name: /^plumbing$/i })).toBeChecked();

    // Locality options follow the edited city (Eluru localities only).
    const locality = screen.getByLabelText(/^locality$/i);
    expect(locality.querySelector('option[value="eluru-center"]')).not.toBeNull();
    expect(locality.querySelector('option[value="tanuku-center"]')).toBeNull();
    fireEvent.change(locality, { target: { value: "eluru-center" } });
    expect(locality).toHaveValue("eluru-center");

    fireEvent.change(screen.getByLabelText(/coverage radius/i), { target: { value: "7" } });
    expect(screen.getByLabelText(/coverage radius/i)).toHaveValue(7);
    fireEvent.click(screen.getByRole("checkbox", { name: /^enabled$/i }));
    expect(screen.getByRole("checkbox", { name: /^enabled$/i })).not.toBeChecked();

    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "16.71" } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: "81.1" } });
    expect(screen.getByLabelText(/latitude/i)).toHaveValue(16.71);
    expect(screen.getByLabelText(/longitude/i)).toHaveValue(81.1);

    fireEvent.change(screen.getByLabelText(/reason/i), {
      target: { value: "PREVIEW coverage correction" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save preview changes/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("renders only the fields a minimal registry record carries", () => {
    render(<Harness editingKind="registry" initialEdit={{ id: "sample-minimal" }} />);
    expect(screen.getByLabelText(/stable preview id/i)).toHaveValue("sample-minimal");
    expect(screen.queryByLabelText(/english name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^status$/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save preview changes/i })).toBeEnabled();
  });

  it("closing the edit dialog clears the record being edited", () => {
    render(
      <Harness
        editingKind="registry"
        initialEdit={{
          id: "sample-city",
          names: { "en-IN": "Preview city", "te-IN": "", "hi-IN": "" },
        }}
      />,
    );
    expect(screen.getByLabelText(/telugu name/i)).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: /^close$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("disables saving while a save is busy", () => {
    render(<Harness editingKind="registry" busy initialEdit={{ id: "sample-busy" }} />);
    expect(screen.getByRole("button", { name: /save preview changes/i })).toBeDisabled();
  });
});

describe("merchant and person edit modals", () => {
  it("edits merchant status, coverage, skills and schedule", () => {
    const onSave = vi.fn();
    render(
      <Harness
        editingKind="merchant"
        onSave={onSave}
        initialEdit={{
          id: "sample-m1",
          name: "PREVIEW Spark & Flow",
          status: "active",
          verification: "approved",
          capacity: 20,
          hours: "08:00–20:00",
          cityIds: ["tanuku"],
          zones: ["Tanuku"],
          skills: ["electrician"],
          serviceIds: ["electrician"],
          travelRadiusKm: 3,
          workDays: [1, 2, 3],
          blackouts: ["2026-12-25"],
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/english name/i), {
      target: { value: "PREVIEW Spark & Flow North" },
    });
    fireEvent.change(screen.getByLabelText(/^status$/i), { target: { value: "unavailable" } });
    // The verification select is labelled by its location-copy key.
    fireEvent.change(screen.getByLabelText(/not approved/i), { target: { value: "pending" } });
    fireEvent.change(screen.getByLabelText(/^capacity$/i), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText(/^hours/i), { target: { value: "09:00–18:00" } });
    expect(screen.getByLabelText(/^status$/i)).toHaveValue("unavailable");
    expect(screen.getByLabelText(/^capacity$/i)).toHaveValue(12);

    fireEvent.click(screen.getByRole("checkbox", { name: /^velpur$/i }));
    expect(screen.getByRole("checkbox", { name: /^velpur$/i })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /plumbing repair/i }));
    expect(screen.getByRole("checkbox", { name: /plumbing repair/i })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /^ac service$/i }));
    expect(screen.getByRole("checkbox", { name: /^ac service$/i })).toBeChecked();

    fireEvent.change(screen.getByLabelText(/coverage radius/i), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText(/working days/i), { target: { value: "1,2,3,4,5" } });
    expect(screen.getByLabelText(/working days/i)).toHaveValue("1,2,3,4,5");
    fireEvent.change(screen.getByLabelText(/blocked dates/i), {
      target: { value: "2026-12-25, 2026-12-26" },
    });
    expect(screen.getByLabelText(/blocked dates/i)).toHaveValue("2026-12-25,2026-12-26");
    fireEvent.change(screen.getByLabelText(/blocked dates/i), { target: { value: "" } });
    expect(screen.getByLabelText(/blocked dates/i)).toHaveValue("");

    fireEvent.change(screen.getByLabelText(/reason/i), {
      target: { value: "PREVIEW merchant schedule update" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save preview changes/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("edits a person in Telugu, including role and merchant assignment", () => {
    const onSave = vi.fn();
    render(
      <Harness
        editingKind="person"
        locale="te-IN"
        onSave={onSave}
        initialEdit={{
          id: "sample-t1",
          name: "PREVIEW Technician A",
          role: "technician",
          merchantId: "",
          deactivated: false,
          unavailable: true,
        }}
      />,
    );

    const role = screen.getByLabelText(/ప్రివ్యూ పాత్ర/);
    expect(role.querySelector('option[value="customer"]')).toHaveTextContent("కస్టమర్");
    fireEvent.change(role, { target: { value: "operations" } });
    expect(role).toHaveValue("operations");

    const merchant = screen.getByLabelText(/వ్యాపారులు/);
    fireEvent.change(merchant, { target: { value: "sample-m1" } });
    expect(merchant).toHaveValue("sample-m1");

    fireEvent.click(screen.getByRole("checkbox", { name: /నిష్క్రియం/ }));
    expect(screen.getByRole("checkbox", { name: /నిష్క్రియం/ })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /ఆఫ్‌లైన్/ }));
    expect(screen.getByRole("checkbox", { name: /ఆఫ్‌లైన్/ })).not.toBeChecked();

    fireEvent.change(screen.getByLabelText(/కారణం/), {
      target: { value: "PREVIEW role correction" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ప్రివ్యూ మార్పు/ }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe("pending-change confirmation modal", () => {
  const pending = { type: "registry" as const, payload: { entity: "cities" } };

  it("confirms the pending change and surfaces errors", () => {
    const onConfirm = vi.fn();
    render(
      <Harness
        editingKind="registry"
        initialEdit={null}
        initialPending={pending}
        error="Check required fields and references. Nothing was saved."
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByText(/preview fixtures/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/nothing was saved/i);
    fireEvent.click(screen.getByRole("button", { name: /^confirm$/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cancelling dismisses the pending change without confirming", () => {
    const onConfirm = vi.fn();
    render(
      <Harness
        editingKind="registry"
        initialEdit={null}
        initialPending={pending}
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("closing the confirmation dialog also dismisses it", () => {
    render(<Harness editingKind="registry" initialEdit={null} initialPending={pending} busy />);
    expect(screen.getByRole("button", { name: /^confirm$/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^close$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders no dialog when nothing is being edited or confirmed", () => {
    render(<Harness editingKind="registry" initialEdit={null} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
