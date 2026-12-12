import { useState } from "react";
import { fromLocalInputValue, nextFullHour, toLocalInputValue } from "../lib/format";
import type { Place, TripRequest } from "../types";
import PlaceInput from "./PlaceInput";

const MAX_LOAD_LB = 150_000;
const MAX_DAYS_AHEAD = 7;
const DEFAULT_LOAD_LB = 40_000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

type FormErrors = Partial<Record<"origin" | "destination" | "departure" | "load", string>>;

interface FormValues {
  origin: Place | null;
  destination: Place | null;
  departure: string;
  load: string;
}

/** Mirrors the API's validation so most mistakes are caught before a request. */
function validate({ origin, destination, departure, load }: FormValues, now: number): FormErrors {
  const e: FormErrors = {};
  if (!origin) e.origin = "Choose a starting point from the list.";
  if (!destination) e.destination = "Choose a destination from the list.";
  if (origin && destination && origin.lat === destination.lat && origin.lng === destination.lng)
    e.destination = "Destination must differ from the origin.";
  const dep = new Date(departure).getTime();
  if (Number.isNaN(dep)) e.departure = "Enter a departure date and time.";
  else if (dep < now - HOUR_MS) e.departure = "Departure is in the past.";
  else if (dep > now + MAX_DAYS_AHEAD * DAY_MS) e.departure = "Forecasts cover the next 7 days only.";
  const lb = Number(load);
  if (!Number.isInteger(lb) || lb < 1 || lb > MAX_LOAD_LB)
    e.load = `Enter a whole number from 1 to ${MAX_LOAD_LB.toLocaleString()} lb.`;
  return e;
}

// Quick-start examples. I-80 across Wyoming is known for wind closures for
// lighter, high-profile trucks — a good showcase for the load rules.
const EXAMPLES: { name: string; origin: Place; destination: Place }[] = [
  {
    name: "Salt Lake City → Cheyenne",
    origin: { label: "Salt Lake City, UT, USA", lat: 40.7608, lng: -111.891 },
    destination: { label: "Cheyenne, WY, USA", lat: 41.14, lng: -104.8202 },
  },
  {
    name: "Dallas → Denver",
    origin: { label: "Dallas, TX, USA", lat: 32.7767, lng: -96.797 },
    destination: { label: "Denver, CO, USA", lat: 39.7392, lng: -104.9903 },
  },
  {
    name: "Chicago → Minneapolis",
    origin: { label: "Chicago, IL, USA", lat: 41.8781, lng: -87.6298 },
    destination: { label: "Minneapolis, MN, USA", lat: 44.9778, lng: -93.265 },
  },
];

interface Props {
  onSubmit: (req: TripRequest) => void;
  loading: boolean;
  initial?: TripRequest;
}

const Dot = ({ className }: { className: string }) => <span className={`block h-2.5 w-2.5 rounded-full ${className}`} />;

export default function TripForm({ onSubmit, loading, initial }: Props) {
  const [origin, setOrigin] = useState<Place | null>(initial?.origin ?? null);
  const [destination, setDestination] = useState<Place | null>(initial?.destination ?? null);
  // A saved trip's departure may already be past: start from the next full hour then.
  const [departure, setDeparture] = useState(() => {
    const saved = initial ? new Date(initial.departure_time) : null;
    return toLocalInputValue(saved && saved.getTime() > Date.now() ? saved : nextFullHour());
  });
  const [load, setLoad] = useState(String(initial?.load_weight_lb ?? DEFAULT_LOAD_LB));
  const [errors, setErrors] = useState<FormErrors>({});
  const [limits] = useState(() => {
    const now = new Date();
    return { min: toLocalInputValue(now), max: toLocalInputValue(new Date(now.getTime() + MAX_DAYS_AHEAD * DAY_MS)) };
  });

  // Editing a field clears its message; everything is re-checked on submit.
  const clear = (field: keyof FormErrors) =>
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate({ origin, destination, departure, load }, Date.now());
    setErrors(found);
    if (Object.keys(found).length || !origin || !destination) return;
    onSubmit({
      origin,
      destination,
      departure_time: fromLocalInputValue(departure),
      load_weight_lb: Number(load),
    });
  }

  const show = (field: keyof FormErrors) => errors[field];

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="relative space-y-3">
        <PlaceInput
          label="From"
          placeholder="City, address or terminal"
          value={origin}
          onChange={(p) => {
            setOrigin(p);
            clear("origin");
          }}
          icon={<Dot className="bg-emerald-500 ring-2 ring-emerald-100" />}
        />
        {show("origin") && <p className="-mt-2 text-xs text-red-600">{errors.origin}</p>}
        <PlaceInput
          label="To"
          placeholder="Destination"
          value={destination}
          onChange={(p) => {
            setDestination(p);
            clear("destination");
          }}
          icon={<Dot className="bg-slate-900 ring-2 ring-slate-200" />}
        />
        {show("destination") && <p className="-mt-2 text-xs text-red-600">{errors.destination}</p>}
        <button
          type="button"
          title="Swap origin and destination"
          aria-label="Swap origin and destination"
          onClick={() => {
            setOrigin(destination);
            setDestination(origin);
          }}
          className="absolute top-[52px] right-2 z-10 rounded-full border border-slate-200 bg-white p-1 text-slate-500 shadow-sm hover:text-brand"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
            <path d="M6 3l-3 3h2v8h2V6h2L6 3zm8 14l3-3h-2V6h-2v8h-2l3 3z" />
          </svg>
        </button>
      </div>

      <div className="grid grid-cols-5 gap-3">
        <div className="col-span-3">
          <label htmlFor="departure" className="mb-1 block text-xs font-medium tracking-wide text-slate-500 uppercase">
            Departure
          </label>
          <input
            id="departure"
            type="datetime-local"
            value={departure}
            min={limits.min}
            max={limits.max}
            onChange={(e) => {
              setDeparture(e.target.value);
              clear("departure");
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </div>
        <div className="col-span-2">
          <label htmlFor="load" className="mb-1 block text-xs font-medium tracking-wide text-slate-500 uppercase">
            Load (lb)
          </label>
          <input
            id="load"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_LOAD_LB}
            step={1000}
            value={load}
            onChange={(e) => {
              setLoad(e.target.value);
              clear("load");
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </div>
      {show("departure") && <p className="-mt-2 text-xs text-red-600">{errors.departure}</p>}
      {show("load") && <p className="-mt-2 text-xs text-red-600">{errors.load}</p>}

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-70"
      >
        {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
        {loading ? "Planning…" : "Find the safest route"}
      </button>

      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-500">
        <span>Try:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex.name}
            type="button"
            onClick={() => {
              setOrigin(ex.origin);
              setDestination(ex.destination);
              setErrors({});
            }}
            className="rounded-full border border-slate-200 bg-white px-2 py-0.5 hover:border-brand hover:text-brand"
          >
            {ex.name}
          </button>
        ))}
      </div>
    </form>
  );
}
