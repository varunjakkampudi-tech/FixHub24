export type FieldOption = { value: string; label: string };
type Patch = (key: string, value: unknown) => void;

export function AdminField({
  fieldKey,
  label,
  value,
  type = "text",
  patch,
}: {
  fieldKey: string;
  label: string;
  value: unknown;
  type?: string;
  patch: Patch;
}) {
  return (
    <label className="form-label" key={fieldKey}>
      {label}
      <input
        className="form-input mt-2"
        type={type}
        maxLength={300}
        value={String(value ?? "")}
        onChange={(e) =>
          patch(fieldKey, type === "number" ? Number(e.target.value) : e.target.value)
        }
      />
    </label>
  );
}

export function AdminSelectField({
  fieldKey,
  label,
  value,
  options,
  patch,
}: {
  fieldKey: string;
  label: string;
  value: unknown;
  options: FieldOption[];
  patch: Patch;
}) {
  return (
    <label className="form-label">
      {label}
      <select
        className="form-input mt-2"
        value={String(value ?? "")}
        onChange={(e) => patch(fieldKey, e.target.value)}
      >
        {options.map((o) => (
          <option value={o.value} key={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AdminChecks({
  fieldKey,
  label,
  values,
  options,
  patch,
}: {
  fieldKey: string;
  label: string;
  values: unknown;
  options: FieldOption[];
  patch: Patch;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="form-label mb-2">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-3">
            <input
              className="size-5 shrink-0"
              type="checkbox"
              checked={Array.isArray(values) && values.includes(o.value)}
              onChange={(e) =>
                patch(
                  fieldKey,
                  e.target.checked
                    ? [...(Array.isArray(values) ? values : []), o.value]
                    : (Array.isArray(values) ? values : []).filter((v) => v !== o.value),
                )
              }
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AdminFilterSelect({
  label,
  allLabel,
  value,
  set,
  options,
}: {
  label: string;
  allLabel: string;
  value: string;
  set: (v: string) => void;
  options: FieldOption[];
}) {
  return (
    <label className="form-label">
      {label}
      <select className="form-input mt-2" value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
