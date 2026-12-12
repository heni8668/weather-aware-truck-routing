import { recommendationHeading } from "../lib/routesTable";
import type { Recommendation as Rec } from "../types";

interface Props {
  recommendation: Rec;
  routeLabel: string;
  routeCount: number;
}

export default function Recommendation({ recommendation, routeLabel, routeCount }: Props) {
  const heading = recommendationHeading(recommendation.safe);
  return (
    <div className="space-y-2">
      {!recommendation.safe && (
        <div role="alert" className="rounded-md border border-red-200 border-l-[3px] border-l-red-600 bg-red-50 px-3 py-2.5">
          <p className="font-semibold text-red-900">No safe route at this departure</p>
          <p className="mt-0.5 text-red-800">
            Every route crosses No Travel conditions. Try a later departure or a lighter load; the forecast timeline
            shows when conditions ease.
          </p>
        </div>
      )}
      <div
        className={`rounded-md border border-l-[3px] px-3 py-2.5 ${
          heading.safe ? "border-slate-200 border-l-accent" : "border-slate-200 border-l-slate-500"
        }`}
      >
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          {heading.safe && (
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-accent" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
          )}
          {heading.title}
        </p>
        <p className="mt-0.5 font-semibold text-slate-900">{routeLabel}</p>
        <p className="mt-0.5 text-slate-600">{recommendation.reason}</p>
      </div>
      {routeCount < 3 && (
        <p className="text-xs text-slate-500">
          Only {routeCount} distinct route{routeCount === 1 ? "" : "s"} exist{routeCount === 1 ? "s" : ""} between these
          points.
        </p>
      )}
    </div>
  );
}
