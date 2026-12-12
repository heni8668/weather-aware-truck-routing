import { useEffect, useState } from "react";

const STEPS = [
  "Finding up to 3 routes…",
  "Placing checkpoints every 10, 25 and 50 miles…",
  "Reading the forecast at each checkpoint's ETA…",
  "Scoring risk with your load and ranking routes…",
];

export function PlanningProgress() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1600);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-3" aria-live="polite">
      <p className="text-sm font-medium text-slate-700">{STEPS[step]}</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="skeleton h-4 w-1/3 rounded" />
          <div className="skeleton mt-3 h-3 w-full rounded" />
          <div className="skeleton mt-2 h-2.5 w-full rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <p className="font-semibold">Couldn't plan this trip</p>
      <p className="mt-0.5 text-red-700">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-xs font-semibold text-red-800 underline">
          Try again
        </button>
      )}
    </div>
  );
}

const FEATURES = [
  ["3 route options", "Alternatives from Google, so you can trade time for safety."],
  ["Weather at your ETA", "Checked every 10, 25 or 50 miles for the hour the truck gets there."],
  ["Load-aware risk", "Wind limits tighten for heavier loads, following fleet safety rules."],
  ["48-hour outlook", "Scrub the corridor heatmap to see if waiting a few hours helps."],
];

export function EmptyState() {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-4">
      <p className="text-sm text-slate-600">Enter a trip to compare routes by weather risk and drive time.</p>
      <ul className="space-y-2.5">
        {FEATURES.map(([title, text]) => (
          <li key={title} className="flex gap-2.5 text-sm">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <span>
              <span className="font-medium text-slate-800">{title}.</span>{" "}
              <span className="text-slate-500">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
