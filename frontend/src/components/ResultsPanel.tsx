import { routeRows } from "../lib/routesTable";
import CheckpointTable, { type CheckpointHighlight } from "./CheckpointTable";
import type { Interval, Trip } from "../types";
import Recommendation from "./Recommendation";
import RoutesTable from "./RoutesTable";
import TripHeader from "./TripHeader";

interface Props {
  trip: Trip;
  interval: Interval;
  onIntervalChange: (interval: Interval) => void;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onHoverRoute: (id: string | null) => void;
  onHighlight: (highlight: CheckpointHighlight | null) => void;
}

export default function ResultsPanel({
  trip,
  interval,
  onIntervalChange,
  selectedRouteId,
  onSelectRoute,
  onHoverRoute,
  onHighlight,
}: Props) {
  const { recommendation } = trip.result.intervals[`${interval}`];
  const rows = routeRows(trip, interval);
  const recommended = rows.find((r) => r.recommended)?.route;
  const selected = rows.find((r) => r.route.id === selectedRouteId);

  return (
    <div>
      <TripHeader trip={trip} interval={interval} onIntervalChange={onIntervalChange} />
      <section className="space-y-3 border-b border-slate-200 p-3 sm:p-4" aria-label="Route options">
        <Recommendation
          recommendation={recommendation}
          routeLabel={recommended?.label ?? recommendation.route_id}
          routeCount={rows.length}
        />
        <div>
          <h3 className="label mb-2">Routes</h3>
          <RoutesTable rows={rows} safe={recommendation.safe} selectedRouteId={selectedRouteId} onSelectRoute={onSelectRoute} onHoverRoute={onHoverRoute} />
          <p className="mt-2 text-[11px] leading-4 text-slate-500">
            Ranked by No Travel (NT) miles, then Severe miles, High miles, average risk (0–4, weighted by miles) and drive
            time. Weather is read at each checkpoint for the hour the truck arrives.
          </p>
        </div>
      </section>
      {selected && (
        <CheckpointTable
          routeId={selected.route.id}
          routeLabel={selected.route.label}
          checkpoints={selected.checkpoints}
          onHighlight={onHighlight}
        />
      )}
    </div>
  );
}
