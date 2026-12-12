import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useEffect, useId, useRef, useState } from "react";
import { syncedText } from "../lib/placeSync";
import type { Place } from "../types";

interface Suggestion {
  id: string;
  main: string;
  secondary: string;
  prediction: google.maps.places.PlacePrediction;
}

interface Props {
  label: string;
  placeholder: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  icon: React.ReactNode;
}

const DEBOUNCE_MS = 250;

/** Address search backed by Places API (New) autocomplete. */
export default function PlaceInput({ label, placeholder, value, onChange, icon }: Props) {
  const places = useMapsLibrary("places");
  const inputId = useId();
  const listId = useId();
  const [text, setText] = useState(value?.label ?? "");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sessionToken = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const requestId = useRef(0);

  // Keep the text in sync when the value is set from outside (examples, swap),
  // but not when this input cleared it because the user started editing.
  const [syncedValue, setSyncedValue] = useState(value);
  const [selfCleared, setSelfCleared] = useState(false);
  if (value !== syncedValue) {
    setSyncedValue(value);
    setText(syncedText(value, selfCleared, text));
    setSelfCleared(false);
  }

  const searching = Boolean(places) && open && text.trim().length >= 2 && text !== value?.label;

  useEffect(() => {
    if (!places || !searching) return;
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      sessionToken.current ??= new places.AutocompleteSessionToken();
      try {
        const { suggestions: results } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          sessionToken: sessionToken.current,
        });
        if (id !== requestId.current) return; // a newer keystroke won
        setSuggestions(
          results
            .filter((s) => s.placePrediction)
            .slice(0, 6)
            .map((s) => {
              const p = s.placePrediction!;
              return {
                id: p.placeId,
                main: p.mainText?.text ?? p.text.text,
                secondary: p.secondaryText?.text ?? "",
                prediction: p,
              };
            }),
        );
        setActive(0);
        setError(null);
      } catch {
        if (id === requestId.current) setError("Address search is unavailable right now.");
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [places, text, searching]);

  async function choose(s: Suggestion) {
    setOpen(false);
    setSuggestions([]);
    try {
      const place = s.prediction.toPlace();
      await place.fetchFields({ fields: ["location", "formattedAddress", "displayName"] });
      sessionToken.current = null; // session ends with fetchFields
      if (!place.location) throw new Error("no location");
      const placeLabel = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
      onChange({ label: placeLabel, lat: place.location.lat(), lng: place.location.lng() });
    } catch {
      setError("Could not load that place. Try another.");
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!visible.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % visible.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(visible[Math.min(active, visible.length - 1)]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const visible = searching ? suggestions : [];
  const showList = visible.length > 0;

  return (
    <div className="relative">
      <label htmlFor={inputId} className="mb-1 block text-xs font-medium tracking-wide text-slate-500 uppercase">
        {label}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">{icon}</span>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={places ? placeholder : "Loading address search…"}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            if (value) {
              setSelfCleared(true);
              onChange(null);
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm shadow-sm transition outline-none placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </div>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {visible.map((s, i) => (
            <li
              key={s.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(s);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 text-sm ${i === active ? "bg-orange-50" : ""}`}
            >
              <div className="font-medium text-slate-800">{s.main}</div>
              {s.secondary && <div className="text-xs text-slate-500">{s.secondary}</div>}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
