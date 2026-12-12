import { formatDateTimeLong } from "../lib/format";
import type { Checkpoint } from "../types";
import RiskBadge from "./RiskBadge";

interface Props {
  x: number;
  y: number;
  routeLabel: string;
  checkpoint: Checkpoint;
}

export default function CheckpointTooltip({ x, y, routeLabel, checkpoint: c }: Props) {
  return (
    <div
      className="pointer-events-none absolute z-20 w-56 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-md border border-slate-200 bg-white p-2.5 text-xs shadow-lg"
      style={{ left: x, top: y }}
      role="tooltip"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="num font-semibold text-slate-900">
          {routeLabel} · mi {Math.round(c.mile)}
        </span>
        <RiskBadge level={c.level} />
      </div>
      <div className="num mt-0.5 text-slate-500">ETA {formatDateTimeLong(c.eta)}</div>
      <dl className="num mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-slate-100 pt-2 text-slate-700">
        <dt className="text-slate-500">Wind</dt>
        <dd className="text-right">
          {Math.round(c.wind_mph)} mph <span className="text-slate-400">gust {Math.round(c.gust_mph)}</span>
        </dd>
        <dt className="text-slate-500">Rain</dt>
        <dd className="text-right">{c.rain_in_hr.toFixed(2)} in/hr</dd>
        <dt className="text-slate-500">Snow</dt>
        <dd className="text-right">{c.snow_in_hr.toFixed(1)} in/hr</dd>
        <dt className="text-slate-500">Temp</dt>
        <dd className="text-right">{Math.round(c.temp_f)}°F</dd>
      </dl>
      {c.drivers.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-slate-600">
          {c.drivers.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
