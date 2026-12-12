import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getTrip, planTrip } from "../api/client";
import type { CheckpointHighlight } from "../components/CheckpointTable";
import ForecastSlider from "../components/ForecastSlider";
import MapView from "../components/MapView";
import RecentTrips from "../components/RecentTrips";
import ResultsPanel from "../components/ResultsPanel";
import { EmptyState, ErrorState, PlanningProgress } from "../components/States";
import TopBar from "../components/TopBar";
import TripForm from "../components/TripForm";
import { useHeatmap } from "../hooks/useHeatmap";
import type { Interval, Trip, TripRequest } from "../types";

const DEFAULT_INTERVAL: Interval = 25;

export default function PlannerPage() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const tripQuery = useQuery({
    queryKey: ["trip", tripId],
    queryFn: () => getTrip(tripId!),
    enabled: Boolean(tripId),
    staleTime: Infinity,
  });
  const trip: Trip | null = tripId ? (tripQuery.data ?? null) : null;

  const plan = useMutation({
    mutationFn: planTrip,
    onSuccess: (created) => {
      queryClient.setQueryData(["trip", created.id], created);
      queryClient.invalidateQueries({ queryKey: ["trips"] });
      navigate(`/trips/${created.id}`);
    },
  });

  const [interval, setIntervalMiles] = useState<Interval>(DEFAULT_INTERVAL);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [hoveredRouteId, setHoveredRouteId] = useState<string | null>(null);
  const [hour, setHour] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [highlight, setHighlight] = useState<CheckpointHighlight | null>(null);

  // A different trip: select its recommended route and rewind the slider.
  // (Switching interval keeps the user's own selection.)
  const [shownTripId, setShownTripId] = useState<string | null>(null);
  if (trip && trip.id !== shownTripId) {
    setShownTripId(trip.id);
    setSelectedRouteId(trip.result.intervals[`${interval}`].recommendation.route_id);
    setHour(0);
    setPlaying(false);
  }

  const heatmap = useHeatmap(trip?.id);

  const initial: TripRequest | undefined = trip
    ? {
        origin: trip.origin,
        destination: trip.destination,
        departure_time: trip.departure_time,
        load_weight_lb: trip.load_weight_lb,
      }
    : undefined;

  const onSelectRoute = useCallback((id: string) => setSelectedRouteId(id), []);
  const onHoverRoute = useCallback((id: string | null) => setHoveredRouteId(id), []);
  const onHourChange = useCallback((h: number) => setHour(h), []);
  const onHighlight = useCallback((h: CheckpointHighlight | null) => setHighlight(h), []);

  const planning = plan.isPending;
  const loadingTrip = Boolean(tripId) && tripQuery.isPending;

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto wide:grid wide:grid-cols-[300px_minmax(0,1fr)_420px] wide:overflow-hidden">
        {/* Left: trip input and history */}
        <aside className="panel-scroll order-1 border-b border-slate-200 bg-white md:grid md:grid-cols-2 wide:block wide:overflow-y-auto wide:border-r wide:border-b-0">
          <section className="border-b border-slate-200 p-4 md:border-r md:border-b-0 wide:border-r-0 wide:border-b" aria-label="Trip">
            <h2 className="label mb-3">Trip</h2>
            {/* Remount per trip so the form starts from that trip. */}
            <TripForm key={trip?.id ?? "new"} onSubmit={(req) => plan.mutate(req)} loading={planning} initial={initial} />
          </section>
          <div className="panel-scroll md:max-h-[440px] md:overflow-y-auto wide:max-h-none wide:overflow-visible">
            <RecentTrips currentId={trip?.id} />
          </div>
        </aside>

        {/* Centre: map with the forecast timeline docked under it */}
        <main className="order-2 flex h-[55vh] shrink-0 flex-col border-slate-200 wide:h-auto wide:min-h-0">
          <div className="relative min-h-0 flex-1">
            <MapView
              trip={trip}
              interval={interval}
              selectedRouteId={selectedRouteId}
              hoveredRouteId={hoveredRouteId}
              heatmap={heatmap.data}
              hour={hour}
              showHeatmap={showHeatmap}
              highlight={highlight}
              onSelectRoute={onSelectRoute}
              onHoverRoute={onHoverRoute}
            />
            {planning && (
              <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                <span className="flex items-center gap-2 rounded-md bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white shadow">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Planning routes and reading forecasts…
                </span>
              </div>
            )}
          </div>
          {trip && !planning && (
            <ForecastSlider
              times={heatmap.data?.times}
              loading={heatmap.isPending}
              error={heatmap.isError ? heatmap.error.message : null}
              hour={hour}
              onChange={onHourChange}
              playing={playing}
              onTogglePlay={() => setPlaying((p) => !p)}
              showHeatmap={showHeatmap}
              onToggleHeatmap={() => setShowHeatmap((s) => !s)}
            />
          )}
        </main>

        {/* Right: results */}
        <aside
          className="panel-scroll order-3 border-slate-200 bg-white wide:overflow-y-auto wide:border-l"
          aria-label="Results"
        >
          {plan.isError && (
            <div className="p-4 pb-0">
              <ErrorState
                message={plan.error.message}
                onRetry={plan.variables ? () => plan.mutate(plan.variables) : undefined}
              />
            </div>
          )}
          {planning || loadingTrip ? (
            <PlanningProgress />
          ) : tripQuery.isError ? (
            <div className="p-4">
              <ErrorState message="This trip could not be found. It may have been removed." />
            </div>
          ) : trip ? (
            <ResultsPanel
              trip={trip}
              interval={interval}
              onIntervalChange={setIntervalMiles}
              selectedRouteId={selectedRouteId}
              onSelectRoute={onSelectRoute}
              onHoverRoute={onHoverRoute}
              onHighlight={onHighlight}
            />
          ) : (
            <EmptyState />
          )}
        </aside>
      </div>
    </div>
  );
}
