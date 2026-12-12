import { INTERVALS, type Interval } from "../types";

interface Props {
  value: Interval;
  onChange: (interval: Interval) => void;
}

export default function IntervalToggle({ value, onChange }: Props) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-slate-500">Checkpoint every</span>
      <div role="radiogroup" aria-label="Checkpoint spacing" className="inline-flex rounded-md border border-slate-300 p-px">
        {INTERVALS.map((iv) => (
          <button
            key={iv}
            type="button"
            role="radio"
            aria-checked={iv === value}
            onClick={() => onChange(iv)}
            className={`num h-6 rounded-[5px] px-2 text-xs font-medium transition ${
              iv === value ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {iv} mi
          </button>
        ))}
      </div>
    </div>
  );
}
