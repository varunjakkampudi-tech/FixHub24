import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "./api-client";
import { useFixHub24 } from "./context";
import { useLoad } from "./real-shared";

/**
 * Merchant slot-capacity settings: how many bookings the merchant can hold
 * at once and take per day. Dispatch stops offering new requests once
 * either limit is reached. Copy is inline EN/TE (locales.ts is owned
 * elsewhere); the limits mirror the API validation in api/capacity.ts.
 */

const MAX_CONCURRENT_LIMIT = 50;
const MAX_DAILY_LIMIT = 200;

type Capacity = {
  maxConcurrentBookings: number;
  maxDailyBookings: number;
  activeBookings: number;
  dayBookings: number;
  remainingConcurrent: number;
  remainingDaily: number;
  hasCapacity: boolean;
};

const copy = {
  en: {
    title: "Booking capacity",
    desc: "Set how many bookings you can take. New requests stop coming once a limit is reached.",
    concurrent: "Bookings at the same time",
    concurrentHelp: "Active bookings you can hold together (1-50).",
    daily: "Bookings per day",
    dailyHelp: "Total bookings you can take in one day (1-200).",
    usage: (active: number, concurrent: number, day: number, daily: number) =>
      `Now: ${active} of ${concurrent} active bookings · ${day} of ${daily} bookings today.`,
    full: "You are at full capacity, so new requests are paused until a booking finishes.",
    save: "Save capacity",
    saving: "Saving…",
    saved: "Capacity saved.",
    loading: "Loading your capacity…",
    loadError: "Could not load your capacity. Try again.",
    retry: "Retry",
    invalid: "Enter whole numbers within the shown ranges.",
    dailyBelowConcurrent: "Bookings per day cannot be less than bookings at the same time.",
    saveError: "Could not save your capacity. Try again.",
  },
  te: {
    title: "బుకింగ్ సామర్థ్యం",
    desc: "మీరు ఎన్ని బుకింగ్‌లు తీసుకోగలరో సెట్ చేయండి. ఏదైనా పరిమితి చేరుకున్న తర్వాత కొత్త అభ్యర్థనలు రావు.",
    concurrent: "ఒకే సమయంలో బుకింగ్‌లు",
    concurrentHelp: "మీరు కలిపి నిర్వహించగల క్రియాశీల బుకింగ్‌లు (1-50).",
    daily: "రోజుకు బుకింగ్‌లు",
    dailyHelp: "ఒక రోజులో మీరు తీసుకోగల మొత్తం బుకింగ్‌లు (1-200).",
    usage: (active: number, concurrent: number, day: number, daily: number) =>
      `ప్రస్తుతం: ${concurrent}లో ${active} క్రియాశీల బుకింగ్‌లు · ఈరోజు ${daily}లో ${day} బుకింగ్‌లు.`,
    full: "మీ సామర్థ్యం పూర్తయింది, కాబట్టి ఒక బుకింగ్ పూర్తయ్యే వరకు కొత్త అభ్యర్థనలు నిలిపివేయబడతాయి.",
    save: "సామర్థ్యాన్ని సేవ్ చేయండి",
    saving: "సేవ్ చేస్తోంది…",
    saved: "సామర్థ్యం సేవ్ చేయబడింది.",
    loading: "మీ సామర్థ్యం లోడ్ అవుతోంది…",
    loadError: "మీ సామర్థ్యాన్ని లోడ్ చేయలేకపోయాము. మళ్లీ ప్రయత్నించండి.",
    retry: "మళ్లీ ప్రయత్నించండి",
    invalid: "చూపించిన పరిధుల్లో పూర్ణ సంఖ్యలను నమోదు చేయండి.",
    dailyBelowConcurrent: "రోజుకు బుకింగ్‌లు ఒకే సమయంలో బుకింగ్‌ల కంటే తక్కువగా ఉండకూడదు.",
    saveError: "మీ సామర్థ్యాన్ని సేవ్ చేయలేకపోయాము. మళ్లీ ప్రయత్నించండి.",
  },
} as const;

function asCapacity(value: unknown): Capacity | null {
  if (!value || typeof value !== "object") return null;
  const capacity = (value as { capacity?: unknown }).capacity;
  if (!capacity || typeof capacity !== "object") return null;
  const record = capacity as Record<string, unknown>;
  const numbers = [
    "maxConcurrentBookings",
    "maxDailyBookings",
    "activeBookings",
    "dayBookings",
    "remainingConcurrent",
    "remainingDaily",
  ] as const;
  if (!numbers.every((key) => typeof record[key] === "number")) return null;
  return {
    maxConcurrentBookings: record.maxConcurrentBookings as number,
    maxDailyBookings: record.maxDailyBookings as number,
    activeBookings: record.activeBookings as number,
    dayBookings: record.dayBookings as number,
    remainingConcurrent: record.remainingConcurrent as number,
    remainingDaily: record.remainingDaily as number,
    hasCapacity: record.hasCapacity === true,
  };
}

export function CapacitySettings() {
  const { locale } = useFixHub24();
  const text = locale === "te-IN" ? copy.te : copy.en;
  const {
    data: capacity,
    setData: setCapacity,
    loading,
    reload,
  } = useLoad(async () => {
    const loaded = asCapacity(await apiRequest<unknown>("/api/v1/merchant/capacity"));
    if (!loaded) throw new Error("Unexpected capacity response");
    return loaded;
  });
  // Null means "not edited yet": inputs mirror the loaded/saved limits.
  const [concurrentEdit, setConcurrentEdit] = useState<string | null>(null);
  const [dailyEdit, setDailyEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const concurrent = concurrentEdit ?? (capacity ? String(capacity.maxConcurrentBookings) : "");
  const daily = dailyEdit ?? (capacity ? String(capacity.maxDailyBookings) : "");

  async function save(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    const maxConcurrentBookings = Number(concurrent);
    const maxDailyBookings = Number(daily);
    if (
      !Number.isInteger(maxConcurrentBookings) ||
      maxConcurrentBookings < 1 ||
      maxConcurrentBookings > MAX_CONCURRENT_LIMIT ||
      !Number.isInteger(maxDailyBookings) ||
      maxDailyBookings < 1 ||
      maxDailyBookings > MAX_DAILY_LIMIT
    ) {
      setError(text.invalid);
      return;
    }
    if (maxDailyBookings < maxConcurrentBookings) {
      setError(text.dailyBelowConcurrent);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<unknown>("/api/v1/merchant/capacity", {
        method: "PATCH",
        body: JSON.stringify({ maxConcurrentBookings, maxDailyBookings }),
      });
      const saved = asCapacity(result);
      if (!saved) throw new Error("Unexpected capacity response");
      setCapacity(saved);
      setConcurrentEdit(null);
      setDailyEdit(null);
      setMessage(text.saved);
    } catch {
      setError(text.saveError);
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <section className="space-y-4" aria-busy="true">
        <h2 className="text-lg font-semibold">{text.title}</h2>
        <p role="status" className="text-sm">
          {text.loading}
        </p>
      </section>
    );

  if (!capacity)
    return (
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{text.title}</h2>
        <p role="alert" className="text-sm">
          {text.loadError}
        </p>
        <Button type="button" className="min-h-11" onClick={reload}>
          {text.retry}
        </Button>
      </section>
    );

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{text.title}</h2>
        <p className="text-sm">{text.desc}</p>
        <p className="text-sm">
          {text.usage(
            capacity.activeBookings,
            capacity.maxConcurrentBookings,
            capacity.dayBookings,
            capacity.maxDailyBookings,
          )}
        </p>
        {!capacity.hasCapacity && <p className="text-sm font-medium">{text.full}</p>}
      </div>
      {message && (
        <p role="status" aria-live="polite" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <form className="space-y-4" onSubmit={(event) => void save(event)}>
        <div className="space-y-1">
          <label htmlFor="capacity-concurrent" className="text-sm font-medium">
            {text.concurrent}
          </label>
          <input
            id="capacity-concurrent"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_CONCURRENT_LIMIT}
            step={1}
            required
            value={concurrent}
            disabled={busy}
            onChange={(event) => setConcurrentEdit(event.target.value)}
            aria-describedby="capacity-concurrent-help"
            className="min-h-11 w-full rounded-md border px-3"
          />
          <p id="capacity-concurrent-help" className="text-sm">
            {text.concurrentHelp}
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor="capacity-daily" className="text-sm font-medium">
            {text.daily}
          </label>
          <input
            id="capacity-daily"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_DAILY_LIMIT}
            step={1}
            required
            value={daily}
            disabled={busy}
            onChange={(event) => setDailyEdit(event.target.value)}
            aria-describedby="capacity-daily-help"
            className="min-h-11 w-full rounded-md border px-3"
          />
          <p id="capacity-daily-help" className="text-sm">
            {text.dailyHelp}
          </p>
        </div>
        <Button type="submit" className="min-h-11" disabled={busy}>
          {busy ? text.saving : text.save}
        </Button>
      </form>
    </section>
  );
}
