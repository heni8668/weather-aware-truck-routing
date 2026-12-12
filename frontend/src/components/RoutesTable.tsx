import type { KeyboardEvent } from "react";
import { formatDurationShort } from "../lib/format";
import { formatRiskMiles, type RouteRow } from "../lib/routesTable";
import RiskBadge from "./RiskBadge";
import RiskStrip from "./RiskStrip";

interface Props {
  rows: RouteRow[];
  safe: boolean;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onHoverRoute: (id: string | null) => void;
}

// Route | Mi | Time | No Travel | Severe | High | Avg | Worst
const GRID = "grid grid-cols-[minmax(36px,1fr)_36px_54px_30px_34px_34px_28px_66px] items-center gap-x-1";

const riskCell = (miles: number, tone: string) =>
  `num text-right ${miles > 0 ? `font-semibold ${tone}` : "text-slate-400"}`;

export default function RoutesTable({ rows, safe, selectedRouteId, onSelectRoute, onHoverRoute }: Props) {
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectRoute(id);
    }
  };

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <div role="grid" aria-label="Route comparison" aria-readonly className="min-w-[362px]">
        <div role="row" className={`${GRID} border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] sm:px-3 font-medium text-slate-500`}>
          <span role="columnheader">Route</span>
          <span role="columnheader" className="text-right" title="Distance, miles">Mi</span>
          <span role="columnheader" className="text-right">Time</span>
          <span role="columnheader" className="text-right" title="Miles at No Travel risk">NT</span>
          <span role="columnheader" className="text-right" title="Miles at Severe risk">Sev</span>
          <span role="columnheader" className="text-right" title="Miles at High risk">High</span>
          <span role="columnheader" className="text-right" title="Average risk, 0 Low – 4 No Travel, weighted by miles">Avg</span>
          <span role="columnheader">Worst</span>
        </div>
        {rows.map(({ route, summary, checkpoints, recommended }) => {
          const selected = route.id === selectedRouteId;
          const m = summary.miles_by_level;
          return (
            <div
              key={route.id}
              role="row"
              tabIndex={0}
              aria-selected={selected}
              onClick={() => onSelectRoute(route.id)}
              onKeyDown={(e) => onKey(e, route.id)}
              onMouseEnter={() => onHoverRoute(route.id)}
              onMouseLeave={() => onHoverRoute(null)}
              onFocus={() => onHoverRoute(route.id)}
              onBlur={() => onHoverRoute(null)}
              className={`cursor-pointer border-b border-l-[3px] border-b-slate-100 px-2 py-2 transition sm:px-3 last:border-b-0 focus-visible:bg-slate-50 focus-visible:outline-none ${
                selected ? "border-l-accent bg-slate-50" : "border-l-transparent hover:bg-slate-50"
              }`}
            >
              <div className={GRID}>
                <span role="gridcell" className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-semibold ${
                      selected ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"
                    }`}
                  >
                    {route.id}
                  </span>
                  <span className="sr-only">
                    {route.label}
                    {recommended ? (safe ? ", recommended" : ", least exposure") : ""}
                  </span>
                  {recommended && safe && (
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                      <title>Recommended</title>
                      <path d="m3.5 8.5 3 3 6-7" />
                    </svg>
                  )}
                </span>
                <span role="gridcell" className="num text-right text-slate-700">{Math.round(summary.distance_miles)}</span>
                <span role="gridcell" className="num text-right text-slate-700">{formatDurationShort(summary.duration_s)}</span>
                <span role="gridcell" className={riskCell(m.no_travel, "text-purple-800")}>{formatRiskMiles(m.no_travel)}</span>
                <span role="gridcell" className={riskCell(m.severe, "text-red-700")}>{formatRiskMiles(m.severe)}</span>
                <span role="gridcell" className={riskCell(m.high, "text-orange-700")}>{formatRiskMiles(m.high)}</span>
                <span role="gridcell" className="num text-right text-slate-700">{summary.avg_risk.toFixed(1)}</span>
                <span role="gridcell">
                  <RiskBadge level={summary.worst_level} />
                </span>
              </div>
              <div role="gridcell" className="pl-[26px]">
                {route.description && (
                  <div className="mt-0.5 truncate text-xs text-slate-500" title={route.description}>
                    via {route.description}
                  </div>
                )}
                <div className="mt-1.5">
                  <RiskStrip checkpoints={checkpoints} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
