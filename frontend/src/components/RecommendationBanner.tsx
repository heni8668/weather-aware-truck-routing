import type { Recommendation } from "../types";

interface Props {
  recommendation: Recommendation;
  routeLabel: string;
  routeCount: number;
}

export default function RecommendationBanner({ recommendation, routeLabel, routeCount }: Props) {
  return (
    <div className="space-y-2">
      {!recommendation.safe && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">No safe route at this departure time</p>
          <p className="mt-0.5 text-red-700">
            Every route crosses No Travel conditions. Consider a later departure or a lighter load — use the
            forecast slider to see when conditions improve.
          </p>
        </div>
      )}
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
        <p className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">Recommended</p>
        <p className="mt-0.5 text-base font-semibold text-slate-900">{routeLabel}</p>
        <p className="mt-1 text-sm text-slate-700">{recommendation.reason}</p>
      </div>
      {routeCount < 3 && (
        <p className="text-xs text-slate-500">
          Only {routeCount} distinct route{routeCount === 1 ? "" : "s"} exist{routeCount === 1 ? "s" : ""} between
          these points.
        </p>
      )}
    </div>
  );
}
