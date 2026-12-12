import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listTrips } from "../api/client";
import { formatDateTimeLong } from "../lib/format";
import { shortPlace } from "../lib/routesTable";

export default function RecentTrips({ currentId }: { currentId?: string }) {
  const { data } = useQuery({ queryKey: ["trips"], queryFn: listTrips });
  const trips = (data ?? []).slice(0, 8);
  if (!trips.length) return null;

  return (
    <section aria-label="Recent trips" className="p-3 sm:p-4">
      <h2 className="label mb-2">Recent trips</h2>
      <ul className="-mx-2">
        {trips.map((t) => {
          const active = t.id === currentId;
          return (
            <li key={t.id}>
              <Link
                to={`/trips/${t.id}`}
                aria-current={active ? "page" : undefined}
                className={`block rounded-md border-l-2 px-2 py-1.5 transition ${
                  active ? "border-accent bg-slate-100" : "border-transparent hover:bg-slate-50"
                }`}
              >
                <div className="truncate font-medium text-slate-800">
                  {shortPlace(t.origin.label)} → {shortPlace(t.destination.label)}
                </div>
                <div className="num truncate text-xs text-slate-500">
                  {formatDateTimeLong(t.departure_time)} · {t.load_weight_lb.toLocaleString()} lb
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
