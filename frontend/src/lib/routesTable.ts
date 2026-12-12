import type { Checkpoint, Interval, RouteInfo, RouteSummary, Trip } from "../types";

export interface RouteRow {
  route: RouteInfo;
  summary: RouteSummary;
  checkpoints: Checkpoint[];
  rank: number;
  recommended: boolean;
}

/** Miles at a risk level for a table cell: "—" when none, no unit. */
export function formatRiskMiles(miles: number): string {
  if (miles <= 0) return "—";
  return miles < 10 ? miles.toFixed(1) : String(Math.round(miles));
}

/** One row per route, in the backend's ranking order. */
export function routeRows(trip: Trip, interval: Interval): RouteRow[] {
  const result = trip.result.intervals[`${interval}`];
  const byId = new Map(trip.result.routes.map((r) => [r.id, r]));
  return result.recommendation.ranking.flatMap((id, index) => {
    const route = byId.get(id);
    if (!route) return [];
    return [
      {
        route,
        summary: result.summaries[id],
        checkpoints: result.checkpoints[id] ?? [],
        rank: index + 1,
        recommended: id === result.recommendation.route_id,
      },
    ];
  });
}

/** "Dallas, TX, USA" → "Dallas". */
export const shortPlace = (label: string): string => label.split(",")[0].trim();

/** Heading for the backend's pick: a route crossing No Travel is never "recommended". */
export function recommendationHeading(safe: boolean): { title: string; safe: boolean } {
  return safe ? { title: "Recommended", safe } : { title: "Least exposure", safe };
}
