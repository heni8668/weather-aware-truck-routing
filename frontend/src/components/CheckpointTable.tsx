import { Fragment } from "react";
import { formatDateTime } from "../lib/format";
import type { Checkpoint } from "../types";
import RiskBadge from "./RiskBadge";

export interface CheckpointHighlight {
  routeId: string;
  mile: number;
}

interface Props {
  routeId: string;
  routeLabel: string;
  checkpoints: Checkpoint[];
  onHighlight: (highlight: CheckpointHighlight | null) => void;
}

const muted = (value: number, text: string) => (value > 0 ? text : <span className="text-slate-300">{text}</span>);

export default function CheckpointTable({ routeId, routeLabel, checkpoints, onHighlight }: Props) {
  return (
    <section className="p-3 sm:p-4" aria-label={`Checkpoints for ${routeLabel}`}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="label">Checkpoints · {routeLabel}</h3>
        <span className="num text-xs text-slate-500">{checkpoints.length} points</span>
      </div>
      <div className="panel-scroll max-h-[420px] overflow-auto rounded-md border border-slate-200" onMouseLeave={() => onHighlight(null)}>
        <table className="num w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] text-slate-500">
            <tr className="[&>th]:border-b [&>th]:border-slate-200 [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-medium">
              <th className="text-right">Mile</th>
              <th>ETA</th>
              <th className="text-right" title="Sustained wind / gust, mph">Wind</th>
              <th className="text-right" title="Rain + showers, in/hr">Rain</th>
              <th className="text-right" title="Snowfall, in/hr">Snow</th>
              <th className="text-right">Temp</th>
              <th>Risk</th>
            </tr>
          </thead>
          <tbody>
            {checkpoints.map((c) => (
              <Fragment key={c.mile}>
              <tr
                onMouseEnter={() => onHighlight({ routeId, mile: c.mile })}
                className={`hover:bg-blue-50/60 [&>td]:px-2 [&>td]:py-1 ${c.drivers.length ? "" : "border-b border-slate-100"}`}
              >
                <td className="text-right font-medium text-slate-900">{Math.round(c.mile)}</td>
                <td className="whitespace-nowrap text-slate-600">{formatDateTime(c.eta)}</td>
                <td className="text-right whitespace-nowrap text-slate-700">
                  {Math.round(c.wind_mph)}
                  <span className="text-slate-400"> / {Math.round(c.gust_mph)}</span>
                </td>
                <td className="text-right text-slate-700">{muted(c.rain_in_hr, c.rain_in_hr.toFixed(2))}</td>
                <td className="text-right text-slate-700">{muted(c.snow_in_hr, c.snow_in_hr.toFixed(1))}</td>
                <td className="text-right text-slate-700">{Math.round(c.temp_f)}°</td>
                <td>
                  <RiskBadge level={c.level} />
                </td>
              </tr>
              {c.drivers.length > 0 && (
                <tr
                  onMouseEnter={() => onHighlight({ routeId, mile: c.mile })}
                  className="border-b border-slate-100 hover:bg-blue-50/60"
                >
                  <td />
                  <td colSpan={6} className="px-2 pb-1.5 text-[11px] leading-4 text-slate-500">
                    {c.drivers.join(" · ")}
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] leading-4 text-slate-500">
        Wind in mph (sustained / gust), rain and snow in in/hr, at each checkpoint's ETA. Hover a row to find it on the
        map; elevated rows list what drives the risk.
      </p>
    </section>
  );
}
