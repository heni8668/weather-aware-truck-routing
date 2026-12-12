import type { Interval, Trip } from "../types";
import IntervalToggle from "./IntervalToggle";
import RecommendationBanner from "./RecommendationBanner";
import RouteCard from "./RouteCard";

interface Props {
  trip: Trip;
  interval: Interval;
  onIntervalChange: (interval: Interval) => void;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onHoverRoute: (id: string | null) => void;
}

export default function ResultsPanel({ trip, interval, onIntervalChange, selectedRouteId, onSelectRoute, onHoverRoute }: Props) {
  const result = trip.result.intervals[`${interval}`];
  const { recommendation } = result;
  const routesById = Object.fromEntries(trip.result.routes.map((r) => [r.id, r]));

  return (
    <section className="space-y-3" aria-label="Route options">
      <IntervalToggle value={interval} onChange={onIntervalChange} />
      <RecommendationBanner
        recommendation={recommendation}
        routeLabel={routesById[recommendation.route_id]?.label ?? recommendation.route_id}
        routeCount={trip.result.routes.length}
      />
      <div className="space-y-2">
        {recommendation.ranking.map((id, index) => (
          <RouteCard
            key={id}
            route={routesById[id]}
            summary={result.summaries[id]}
            checkpoints={result.checkpoints[id]}
            rank={index + 1}
            recommended={id === recommendation.route_id}
            selected={id === selectedRouteId}
            onSelect={() => onSelectRoute(id)}
            onHover={(hovering) => onHoverRoute(hovering ? id : null)}
          />
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-slate-500">
        Ranked by fewest No Travel miles, then Severe miles, High miles, average risk (0 Low – 4 No Travel,
        weighted by miles) and drive time. Weather is read at each checkpoint for the truck's estimated arrival.
      </p>
    </section>
  );
}
