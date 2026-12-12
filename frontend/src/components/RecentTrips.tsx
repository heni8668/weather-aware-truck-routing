import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listTrips } from "../api/client";
import { formatDateTimeLong } from "../lib/format";

const short = (label: string) => label.split(",")[0];

export default function RecentTrips({ currentId }: { currentId?: string }) {
  const { data } = useQuery({ queryKey: ["trips"], queryFn: listTrips });
  const trips = (data ?? []).filter((t) => t.id !== currentId).slice(0, 5);
  if (!trips.length) return null;

  return (
    <section aria-label="Recent trips">
      <h2 className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Recent trips</h2>
      <ul className="space-y-1">
        {trips.map((t) => (
          <li key={t.id}>
            <Link
              to={`/trips/${t.id}`}
              className="block rounded-lg px-2.5 py-2 text-sm transition hover:bg-white hover:shadow-sm"
            >
              <div className="font-medium text-slate-800">
                {short(t.origin.label)} → {short(t.destination.label)}
              </div>
              <div className="text-xs text-slate-500">
                {formatDateTimeLong(t.departure_time)} · {t.load_weight_lb.toLocaleString()} lb
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
