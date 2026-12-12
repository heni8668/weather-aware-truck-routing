import { formatDurationShort } from "../lib/format";
import { formatRiskMiles, type RouteRow } from "../lib/routesTable";
import RiskBadge from "./RiskBadge";
import RiskStrip from "./RiskStrip";

interface Props {
  rows: RouteRow[];
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onHoverRoute: (id: string | null) => void;
}

// Route | Dist | Time | Severe | High | Avg | Worst
const GRID = "grid grid-cols-[minmax(0,1fr)_44px_58px_44px_40px_34px_80px] items-center gap-x-2";

export default function RoutesTable({ rows, selectedRouteId, onSelectRoute, onHoverRoute }: Props) {
  return (
    <div className="overflow-hidden rounded-md border border-slate-200" role="table" aria-label="Route comparison">
      <div role="row" className={`${GRID} border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500`}>
        <span role="columnheader">Route</span>
        <span role="columnheader" className="text-right" title="Distance (mi)">Mi</span>
        <span role="columnheader" className="text-right">Time</span>
        <span role="columnheader" className="text-right" title="Miles at Severe or No Travel risk">Severe</span>
        <span role="columnheader" className="text-right" title="Miles at High risk">High</span>
        <span role="columnheader" className="text-right" title="Average risk, 0 Low – 4 No Travel, weighted by miles">Avg</span>
        <span role="columnheader">Worst</span>
      </div>
      {rows.map(({ route, summary, checkpoints, recommended }) => {
        const selected = route.id === selectedRouteId;
        const m = summary.miles_by_level;
        return (
          <button
            key={route.id}
            type="button"
            role="row"
            aria-selected={selected}
            onClick={() => onSelectRoute(route.id)}
            onMouseEnter={() => onHoverRoute(route.id)}
            onMouseLeave={() => onHoverRoute(null)}
            onFocus={() => onHoverRoute(route.id)}
            onBlur={() => onHoverRoute(null)}
            className={`block w-full border-b border-l-[3px] border-b-slate-100 px-3 py-2 text-left transition last:border-b-0 focus-visible:bg-slate-50 focus-visible:outline-none ${
              selected ? "border-l-accent bg-slate-50" : "border-l-transparent hover:bg-slate-50"
            }`}
          >
            <div className={GRID}>
              <span role="cell" className="flex min-w-0 items-center gap-2">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-semibold ${
                    selected ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"
                  }`}
                >
                  {route.id}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1 font-medium text-slate-900">
                    {route.label}
                    {recommended && (
                      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-accent" fill="none" stroke="currentColor" strokeWidth="2.2" aria-label="Recommended">
                        <path d="m3.5 8.5 3 3 6-7" />
                      </svg>
                    )}
                  </span>
                  {route.description && (
                    <span className="block truncate text-xs text-slate-500" title={route.description}>
                      {route.description}
                    </span>
                  )}
                </span>
              </span>
              <span role="cell" className="num text-right text-slate-700">{Math.round(summary.distance_miles)}</span>
              <span role="cell" className="num text-right text-slate-700">{formatDurationShort(summary.duration_s)}</span>
              <span role="cell" className={`num text-right ${m.severe + m.no_travel > 0 ? "font-semibold text-red-700" : "text-slate-400"}`}>
                {formatRiskMiles(m.severe + m.no_travel)}
              </span>
              <span role="cell" className={`num text-right ${m.high > 0 ? "font-semibold text-orange-700" : "text-slate-400"}`}>
                {formatRiskMiles(m.high)}
              </span>
              <span role="cell" className="num text-right text-slate-700">{summary.avg_risk.toFixed(1)}</span>
              <span role="cell">
                <RiskBadge level={summary.worst_level} />
              </span>
            </div>
            <div className="mt-1.5 pl-7">
              <RiskStrip checkpoints={checkpoints} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
