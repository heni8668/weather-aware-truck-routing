import { RISK_LEVELS, RISK_META } from "../lib/risk";

export default function Legend({ showHeatmap }: { showHeatmap: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 p-2.5 text-[11px] shadow-md backdrop-blur">
      <div className="mb-1.5 font-semibold text-slate-700">Weather risk</div>
      <ul className="space-y-1">
        {RISK_LEVELS.map((level) => (
          <li key={level} className="flex items-center gap-2 text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: RISK_META[level].color }} />
            {RISK_META[level].label}
          </li>
        ))}
      </ul>
      <div className="mt-2 border-t border-slate-100 pt-1.5 text-slate-500">
        Selected route is coloured by risk;
        <br />
        other routes are grey.
        {showHeatmap && (
          <>
            <br />
            Heat = corridor risk at the slider hour.
          </>
        )}
      </div>
    </div>
  );
}
