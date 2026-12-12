import { useEffect, useState } from "react";
import { RISK_LEVELS } from "../lib/risk";
import RiskBadge from "./RiskBadge";

const STEPS = [
  "Requesting route alternatives…",
  "Placing checkpoints every 10, 25 and 50 miles…",
  "Reading the forecast at each checkpoint's ETA…",
  "Scoring risk for the load and ranking routes…",
];

export function PlanningProgress() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1800);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-4 p-3 sm:p-4" aria-live="polite">
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">{STEPS[step]}</span>
          <span className="num text-slate-400">
            {step + 1}/{STEPS.length}
          </span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-accent transition-all duration-700" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </div>
      <div className="overflow-hidden rounded-md border border-slate-200">
        <div className="h-7 border-b border-slate-200 bg-slate-50" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2 border-b border-slate-100 px-3 py-3 last:border-b-0">
            <div className="flex gap-3">
              <div className="skeleton h-3 w-1/3 rounded" />
              <div className="skeleton ml-auto h-3 w-1/2 rounded" />
            </div>
            <div className="skeleton h-1 w-full rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-md border border-red-200 border-l-[3px] border-l-red-600 bg-red-50 px-3 py-2.5">
      <p className="font-semibold text-red-900">Couldn't plan this trip</p>
      <p className="mt-0.5 text-red-800">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 h-7 rounded-md border border-red-300 bg-white px-2.5 text-xs font-medium text-red-800 hover:bg-red-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

// Thresholds from the assessment brief, per risk level (Low → No Travel).
const THRESHOLDS: { factor: string; unit: string; bands: string[] }[] = [
  { factor: "Wind", unit: "mph", bands: ["< 25", "25–34", "35–44", "45–54", "≥ 55"] },
  { factor: "Rain", unit: "in/hr", bands: ["< 0.10", "0.10–0.25", "0.25–0.50", "0.50–1.00", "> 1.00"] },
  { factor: "Snow", unit: "in/hr", bands: ["< 0.5", "0.5–1.0", "1.0–2.0", "2.0–3.0", "> 3.0"] },
];

const LOAD_RULES: [string, string, 3 | 4][] = [
  ["Wind ≥ 55 mph", "Any load", 4],
  ["Wind 45–54 mph", "> 30,000 lb", 4],
  ["Wind 35–44 mph", "> 40,000 lb", 3],
];

export function EmptyState() {
  return (
    <div className="space-y-5 p-3 sm:p-4">
      <div>
        <h2 className="text-[15px] font-semibold text-slate-900">No trip selected</h2>
        <p className="mt-1 text-slate-600">
          Enter an origin, destination, departure and load to compare up to three routes by weather risk at each
          checkpoint's arrival time.
        </p>
      </div>

      <section aria-label="Risk thresholds">
        <h3 className="label mb-2">Risk thresholds</h3>
        <div className="overflow-hidden rounded-md border border-slate-200">
          <table className="num w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[11px] text-slate-500">
              <tr className="[&>th]:border-b [&>th]:border-slate-200 [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-medium">
                <th>Level</th>
                {THRESHOLDS.map((t) => (
                  <th key={t.factor} className="text-right">
                    {t.factor} <span className="font-normal text-slate-400">{t.unit}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RISK_LEVELS.map((level) => (
                <tr key={level} className="border-b border-slate-100 last:border-b-0 [&>td]:px-2 [&>td]:py-1">
                  <td>
                    <RiskBadge level={level} />
                  </td>
                  {THRESHOLDS.map((t) => (
                    <td key={t.factor} className="text-right text-slate-700">
                      {t.bands[level]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Load rules">
        <h3 className="label mb-2">Load rules</h3>
        <div className="overflow-hidden rounded-md border border-slate-200">
          <table className="num w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[11px] text-slate-500">
              <tr className="[&>th]:border-b [&>th]:border-slate-200 [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-medium">
                <th>Condition</th>
                <th>Load</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {LOAD_RULES.map(([condition, load, level]) => (
                <tr key={condition} className="border-b border-slate-100 last:border-b-0 [&>td]:px-2 [&>td]:py-1">
                  <td className="text-slate-700">{condition}</td>
                  <td className="text-slate-700">{load}</td>
                  <td>
                    <RiskBadge level={level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-4 text-slate-500">
          A checkpoint takes the highest level from wind, rain, snow and the load rules. Routes are ranked by miles
          of No Travel, Severe and High risk, then average risk, then drive time.
        </p>
      </section>
    </div>
  );
}
