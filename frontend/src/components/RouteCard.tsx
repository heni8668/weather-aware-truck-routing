import { formatDuration, formatMiles } from "../lib/format";
import { RISK_META } from "../lib/risk";
import type { Checkpoint, RouteInfo, RouteSummary } from "../types";
import RiskStrip from "./RiskStrip";

interface Props {
  route: RouteInfo;
  summary: RouteSummary;
  checkpoints: Checkpoint[];
  rank: number;
  recommended: boolean;
  selected: boolean;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`text-sm font-semibold ${tone ?? "text-slate-800"}`}>{value}</div>
    </div>
  );
}

const miles = (m: number) => (m > 0 ? `${m < 10 ? m.toFixed(1) : Math.round(m)} mi` : "—");

export default function RouteCard({ route, summary, checkpoints, rank, recommended, selected, onSelect, onHover }: Props) {
  const m = summary.miles_by_level;
  const worst = RISK_META[summary.worst_level];
  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      aria-pressed={selected}
      className={`w-full rounded-xl border bg-white p-3 text-left shadow-sm transition ${
        selected ? "border-brand ring-2 ring-brand/25" : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
            {route.id}
          </span>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {route.label}
              <span className="ml-1.5 text-xs font-normal text-slate-500">#{rank}</span>
            </div>
            {route.description && <div className="text-xs text-slate-500">via {route.description}</div>}
          </div>
        </div>
        {recommended && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            Recommended
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2">
        <Stat label="Distance" value={formatMiles(summary.distance_miles)} />
        <Stat label="Drive time" value={formatDuration(summary.duration_s)} />
        <Stat label="Avg risk" value={summary.avg_risk.toFixed(2)} />
        <Stat label="Worst" value={worst.label} tone="" />
      </div>

      <div className="mt-3">
        <RiskStrip checkpoints={checkpoints} />
      </div>

      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
        {m.no_travel > 0 && <span className="font-semibold text-purple-800">No Travel {miles(m.no_travel)}</span>}
        <span>Severe {miles(m.severe)}</span>
        <span>High {miles(m.high)}</span>
        <span>Moderate {miles(m.moderate)}</span>
      </div>
    </button>
  );
}
