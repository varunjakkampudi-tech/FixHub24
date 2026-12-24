import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "../demo-model";
import { enabledServices, formattedAddress } from "../location-model";
import { servicePhoto } from "../service-photos";
import { DemoOnly } from "../not-available";
import {
  L,
  useApp,
  Top,
  AppShell,
  Steps,
  catOf,
  usePrice,
  needs,
  type BookSearch,
  slots,
  nextDays,
} from "./shared";

function AppBookDetailsDemo({ search }: { search: BookSearch }) {
  const { tr, locale, state, cityId, draft, updateDraft } = useApp();
  const category = catOf(search.category);
  const price = usePrice(category);
  const navigate = useNavigate();
  const svc = enabledServices(state, cityId).find((s) => s.categoryId === category);
  const m = state.merchants.find((x) => x.id === search.merchant);
  const [need, setNeed] = useState(draft.problem.split(":")[0] || needs[0][0]);
  return (
    <AppShell nav={false}>
      <Top title={`${tr("Book", "బుకింగ్")} ${svc?.names[locale] ?? ""}`} />
      <section className="app-body">
        <Steps step={1} />
        <div className="app-summary">
          {servicePhoto(category) && (
            <img
              src={servicePhoto(category)}
              alt=""
              width={944}
              height={704}
              loading="lazy"
              decoding="async"
            />
          )}
          <div className="min-w-0">
            <strong>{svc?.names[locale]}</strong>
            <span className="app-muted">
              {m?.name ?? tr("Best eligible merchant", "అర్హత ఉన్న ఉత్తమ వ్యాపారి")}
            </span>
            <span>
              {money(price.total, locale)} {tr("est.", "అంచనా")}
            </span>
          </div>
        </div>
        <fieldset className="app-radios">
          <legend className="app-h2">{tr("What do you need?", "మీకు ఏమి కావాలి?")}</legend>
          {needs.map(([en, te]) => (
            <label key={en} className={need === en ? "on" : ""}>
              <input type="radio" name="need" checked={need === en} onChange={() => setNeed(en)} />
              {L(locale, en, te)}
            </label>
          ))}
        </fieldset>
      </section>
      <div className="app-sticky">
        <Button
          size="lg"
          className="app-cta"
          onClick={() => {
            updateDraft({
              service: category,
              problem: `${need}: ${svc?.names["en-IN"] ?? category}`,
            });
            navigate({ to: "/app/book/address", search });
          }}
        >
          {tr("Continue", "కొనసాగించండి")}
        </Button>
      </div>
    </AppShell>
  );
}

/* ---------- 8. Address & time ---------- */

function AppBookAddressDemo({ search }: { search: BookSearch }) {
  const { tr, locale, state, cityId, persona, draft, updateDraft, act, login } = useApp();
  const navigate = useNavigate();
  const days = nextDays(4, locale);
  const owner = persona?.role === "customer" ? persona.id : "sample-c1";
  const addresses = state.registry.addresses.filter(
    (a) => a.customerId === owner && a.cityId === cityId,
  );
  const [addr, setAddr] = useState(
    draft.addressId ?? addresses.find((a) => a.preferred)?.id ?? addresses[0]?.id ?? "",
  );
  const [date, setDate] = useState(search.date || draft.date || days[0]!.iso);
  const [slot, setSlot] = useState(draft.time || "morning");
  const [notes, setNotes] = useState("");
  // Event handler only (button onClick), so the timestamp/id are minted at
  // click time, never during render.
  const addSample = async () => {
    if (persona?.role !== "customer") login("sample-c1");
    const loc = state.registry.localities.find((l) => l.cityId === cityId);
    if (!loc) return;
    const now = Date.now();
    const a = {
      id: `ADDR-${now}`,
      customerId: persona?.role === "customer" ? persona.id : "sample-c1",
      label: "Home" as const,
      house: "PREVIEW 1-1",
      street: "Preview Street",
      landmark: "PREVIEW landmark",
      localityId: loc.id,
      cityId,
      state: "Andhra Pradesh" as const,
      pin: "534211",
      instructions: "",
      lat: loc.center[0],
      lng: loc.center[1],
      confirmedAt: now,
      preferred: true,
      consent: true as const,
      mode: "demo" as const,
    };
    const r = await act({ type: "address", payload: { address: a } });
    if (r.ok) setAddr(a.id);
  };
  const ready = !!addr && !!date;
  return (
    <AppShell nav={false}>
      <Top title={tr("Address & time", "చిరునామా & సమయం")} />
      <section className="app-body">
        <Steps step={2} />
        <h2 className="app-h2">{tr("Service address", "సేవా చిరునామా")}</h2>
        {addresses.length === 0 ? (
          <div className="app-empty">
            <p>{tr("No saved address in this city yet.", "ఈ నగరంలో సేవ్ చేసిన చిరునామా ఇంకా లేదు.")}</p>
            <Button variant="outline" className="mt-3" onClick={addSample}>
              {tr("Use a fictional PREVIEW address", "కల్పిత ప్రివ్యూ చిరునామా వాడండి")}
            </Button>
            <Link className="text-link mt-3 block" to="/customer/addresses/new">
              {tr("Enter an address manually", "చిరునామా నమోదు చేయండి")}
            </Link>
          </div>
        ) : (
          <div className="app-radios">
            {addresses.map((a) => (
              <label key={a.id} className={addr === a.id ? "on" : ""}>
                <input
                  type="radio"
                  name="addr"
                  checked={addr === a.id}
                  onChange={() => setAddr(a.id)}
                />
                <MapPin aria-hidden="true" className="shrink-0" />
                <span className="min-w-0">
                  <strong>{a.label}</strong>
                  <br />
                  <span className="app-muted">{formattedAddress(a, state, locale)}</span>
                </span>
              </label>
            ))}
            <Link to="/customer/addresses" className="text-link">
              {tr("Change or add address", "చిరునామా మార్చండి లేదా జోడించండి")}
            </Link>
          </div>
        )}
        <fieldset className="app-chips-fieldset">
          <legend className="app-h2">{tr("Preferred date", "అనుకూల తేదీ")}</legend>
          <div className="app-chips">
            {days.map((d) => (
              <label key={d.iso} className={date === d.iso ? "on" : ""}>
                <input
                  type="radio"
                  name="booking-date"
                  className="sr-only"
                  checked={date === d.iso}
                  onChange={() => setDate(d.iso)}
                />
                <span>{d.week}</span>
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="app-chips-fieldset">
          <legend className="app-h2">{tr("Preferred time", "అనుకూల సమయం")}</legend>
          <div className="app-chips">
            {slots.map(([k, en, te]) => (
              <label key={k} className={slot === k ? "on" : ""}>
                <input
                  type="radio"
                  name="booking-time"
                  className="sr-only"
                  checked={slot === k}
                  onChange={() => setSlot(k)}
                />
                {L(locale, en, te)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="app-h2 block" htmlFor="notes">
          {tr("Additional notes (optional)", "అదనపు వివరాలు (ఐచ్ఛికం)")}
        </label>
        <textarea
          id="notes"
          className="app-input"
          rows={3}
          maxLength={300}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={tr("e.g. Not cooling properly", "ఉదా: సరిగా చల్లబడటం లేదు")}
        />
      </section>
      <div className="app-sticky">
        <Button
          size="lg"
          className="app-cta"
          disabled={!ready}
          onClick={() => {
            updateDraft({
              addressId: addr,
              date,
              time: slot,
              problem: notes ? `${draft.problem} — ${notes}` : draft.problem,
            });
            navigate({ to: "/app/book/confirm", search });
          }}
        >
          {tr("Continue", "కొనసాగించండి")}
        </Button>
      </div>
    </AppShell>
  );
}

/* ---------- 9. Confirm ---------- */

export function AppBookDetails({ search }: { search: BookSearch }) {
  return (
    <DemoOnly>
      <AppBookDetailsDemo search={search} />
    </DemoOnly>
  );
}

export function AppBookAddress({ search }: { search: BookSearch }) {
  return (
    <DemoOnly>
      <AppBookAddressDemo search={search} />
    </DemoOnly>
  );
}
