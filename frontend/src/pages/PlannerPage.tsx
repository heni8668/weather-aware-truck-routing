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

  // Stacked layouts: once there is something to show, lead with map and results.
  const showResults = Boolean(trip) || planning || loadingTrip || plan.isError || tripQuery.isError;
  const order = showResults
    ? { map: "order-1", results: "order-2", form: "order-3", recent: "order-4" }
    : { form: "order-1", recent: "order-2", map: "order-3", results: "order-4" };

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      {/*
        Wide screens: three columns (trip | map | results).
        Smaller screens stack; with a trip open, the map and results come first.
      */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:grid md:grid-cols-2 md:content-start wide:grid-cols-[300px_minmax(0,1fr)_420px] wide:grid-rows-[auto_minmax(0,1fr)] wide:content-stretch wide:overflow-hidden">
        <section
          className={`${order.form} border-b border-slate-200 bg-white p-3 sm:p-4 md:border-r wide:order-none wide:col-start-1 wide:row-start-1`}
          aria-label="Trip"
        >
          <h2 className="label mb-3">{trip ? "Edit trip" : "Trip"}</h2>
          {/* Remount per trip so the form starts from that trip. */}
          <TripForm key={trip?.id ?? "new"} onSubmit={(req) => plan.mutate(req)} loading={planning} initial={initial} />
        </section>
        <div
          className={`${order.recent} panel-scroll border-b border-slate-200 bg-white md:max-h-[420px] md:overflow-y-auto wide:order-none wide:col-start-1 wide:row-start-2 wide:max-h-none wide:border-r wide:border-b-0`}
        >
          <RecentTrips currentId={trip?.id} />
        </div>

        {/* Centre: map with the forecast timeline docked under it */}
        <main className={`${order.map} flex h-[45vh] shrink-0 flex-col border-b border-slate-200 md:col-span-2 md:h-[50vh] wide:order-none wide:col-span-1 wide:col-start-2 wide:row-span-2 wide:row-start-1 wide:h-auto wide:min-h-0 wide:border-b-0`}>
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
          className={`${order.results} panel-scroll border-b border-slate-200 bg-white md:col-span-2 wide:order-none wide:col-span-1 wide:col-start-3 wide:row-span-2 wide:row-start-1 wide:overflow-y-auto wide:border-b-0 wide:border-l`}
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
