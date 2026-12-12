import { formatDateTimeLong } from "../lib/format";
import { RISK_META } from "../lib/risk";
import type { Checkpoint } from "../types";

interface Props {
  x: number;
  y: number;
  routeLabel: string;
  checkpoint: Checkpoint;
}

export default function CheckpointTooltip({ x, y, routeLabel, checkpoint: c }: Props) {
  const meta = RISK_META[c.level];
  return (
    <div
      className="pointer-events-none absolute z-20 w-60 -translate-x-1/2 -translate-y-[calc(100%+14px)] rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur"
      style={{ left: x, top: y }}
      role="tooltip"
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-900">
          {routeLabel} · mile {Math.round(c.mile)}
        </span>
        <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ backgroundColor: meta.color }}>
          {meta.label}
        </span>
      </div>
      <div className="mt-1 text-slate-500">ETA {formatDateTimeLong(c.eta)}</div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-slate-700">
        <dt className="text-slate-500">Wind</dt>
        <dd>
          {Math.round(c.wind_mph)} mph <span className="text-slate-400">(gust {Math.round(c.gust_mph)})</span>
        </dd>
        <dt className="text-slate-500">Rain</dt>
        <dd>{c.rain_in_hr.toFixed(2)} in/hr</dd>
        <dt className="text-slate-500">Snow</dt>
        <dd>{c.snow_in_hr.toFixed(1)} in/hr</dd>
        <dt className="text-slate-500">Temp</dt>
        <dd>{Math.round(c.temp_f)}°F</dd>
      </dl>
      {c.drivers.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-slate-600">
          {c.drivers.map((d) => (
            <li key={d}>• {d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
