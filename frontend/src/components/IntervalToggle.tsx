import { INTERVALS, type Interval } from "../types";

interface Props {
  value: Interval;
  onChange: (interval: Interval) => void;
}

export default function IntervalToggle({ value, onChange }: Props) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">Weather every</span>
      <div role="radiogroup" aria-label="Checkpoint spacing" className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
        {INTERVALS.map((iv) => (
          <button
            key={iv}
            type="button"
            role="radio"
            aria-checked={iv === value}
            onClick={() => onChange(iv)}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
              iv === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {iv} mi
          </button>
        ))}
      </div>
    </div>
  );
}
