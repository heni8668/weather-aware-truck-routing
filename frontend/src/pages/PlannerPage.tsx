import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getTrip, planTrip } from "../api/client";
import ForecastSlider from "../components/ForecastSlider";
import MapView from "../components/MapView";
import RecentTrips from "../components/RecentTrips";
import ResultsPanel from "../components/ResultsPanel";
import { EmptyState, ErrorState, PlanningProgress } from "../components/States";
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

  const planning = plan.isPending;
  const loadingTrip = Boolean(tripId) && tripQuery.isPending;

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="order-2 flex min-h-0 w-full flex-1 flex-col border-slate-200 bg-slate-50 md:order-1 md:w-[420px] md:flex-none md:border-r">
        <header className="flex items-center gap-2.5 border-b border-slate-200 bg-white px-5 py-3.5">
          <Link to="/" className="flex items-center gap-2.5" aria-label="New trip">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <div>
              <h1 className="text-sm leading-tight font-bold text-slate-900">Weather-Aware Truck Routing</h1>
              <p className="text-xs text-slate-500">Safest route by weather, load and drive time</p>
            </div>
          </Link>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Remount per trip so the form starts from that trip. */}
          <TripForm key={trip?.id ?? "new"} onSubmit={(req) => plan.mutate(req)} loading={planning} initial={initial} />

          {plan.isError && (
            <ErrorState
              message={plan.error.message}
              onRetry={plan.variables ? () => plan.mutate(plan.variables) : undefined}
            />
          )}

          {planning || loadingTrip ? (
            <PlanningProgress />
          ) : tripQuery.isError ? (
            <ErrorState message="This trip could not be found. It may have been removed." />
          ) : trip ? (
            <ResultsPanel
              trip={trip}
              interval={interval}
              onIntervalChange={setIntervalMiles}
              selectedRouteId={selectedRouteId}
              onSelectRoute={onSelectRoute}
              onHoverRoute={onHoverRoute}
            />
          ) : (
            !plan.isError && <EmptyState />
          )}

          <RecentTrips currentId={trip?.id} />
        </div>
      </aside>

      <main className="relative order-1 h-[55vh] shrink-0 md:order-2 md:h-full md:flex-1">
        <MapView
          trip={trip}
          interval={interval}
          selectedRouteId={selectedRouteId}
          hoveredRouteId={hoveredRouteId}
          heatmap={heatmap.data}
          hour={hour}
          showHeatmap={showHeatmap}
          onSelectRoute={onSelectRoute}
          onHoverRoute={onHoverRoute}
        />
        {planning && (
          <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
            <span className="rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-white shadow">
              Planning routes and checking weather…
            </span>
          </div>
        )}
        {trip && !planning && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-3 sm:bottom-6">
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
          </div>
        )}
      </main>
    </div>
  );
}
