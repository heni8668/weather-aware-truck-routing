import { formatDateTime, formatDateTimeLong } from "../lib/format";
import { shortPlace } from "../lib/routesTable";
import type { Interval, Trip } from "../types";
import IntervalToggle from "./IntervalToggle";

interface Props {
  trip: Trip;
  interval: Interval;
  onIntervalChange: (interval: Interval) => void;
}

function Meta({ label, value, full }: { label: string; value: string; full?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="num truncate font-medium text-slate-900" title={full ?? value}>
        {value}
      </dd>
    </div>
  );
}

export default function TripHeader({ trip, interval, onIntervalChange }: Props) {
  return (
    <section className="border-b border-slate-200 p-3 sm:p-4" aria-label="Trip summary">
      <h2 className="truncate text-[15px] font-semibold text-slate-900" title={`${trip.origin.label} → ${trip.destination.label}`}>
        {shortPlace(trip.origin.label)} <span className="font-normal text-slate-400">→</span> {shortPlace(trip.destination.label)}
      </h2>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4">
        <Meta label="Departure" value={formatDateTimeLong(trip.departure_time)} />
        <Meta label="Load" value={`${trip.load_weight_lb.toLocaleString()} lb`} />
        <Meta label="Planned" value={formatDateTime(trip.result.generated_at)} full={formatDateTimeLong(trip.result.generated_at)} />
      </dl>
      <div className="mt-3">
        <IntervalToggle value={interval} onChange={onIntervalChange} />
      </div>
    </section>
  );
}
