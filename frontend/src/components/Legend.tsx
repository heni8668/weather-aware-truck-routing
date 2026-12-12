import { RISK_LEVELS, RISK_META } from "../lib/risk";

export default function Legend({ showHeatmap }: { showHeatmap: boolean }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600 shadow-sm">
      <ul className="flex items-center gap-3">
        <li className="font-medium text-slate-700">Risk</li>
        {RISK_LEVELS.map((level) => (
          <li key={level} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: RISK_META[level].color }} />
            {RISK_META[level].label}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-slate-500">
        Selected route coloured by risk, others grey{showHeatmap ? "; shading = corridor risk at the timeline hour" : ""}.
      </p>
    </div>
  );
}
