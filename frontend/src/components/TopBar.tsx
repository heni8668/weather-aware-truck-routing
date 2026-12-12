import { Link } from "react-router-dom";
import { useApiHealth } from "../hooks/useApiHealth";

const STATUS = {
  checking: { dot: "bg-slate-300", text: "Checking API…" },
  online: { dot: "bg-emerald-500", text: "API online" },
  offline: { dot: "bg-red-500", text: "API unreachable" },
} as const;

export default function TopBar() {
  const status = STATUS[useApiHealth()];
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
      <Link to="/" className="flex items-center gap-2.5" aria-label="Truck Routing home">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M3 17V6a1 1 0 0 1 1-1h10v12" />
            <path d="M14 9h4l3 4v4h-7" />
            <circle cx="7.5" cy="17.5" r="1.5" />
            <circle cx="17.5" cy="17.5" r="1.5" />
          </svg>
        </span>
        <span className="text-sm font-semibold text-slate-900">Truck Routing</span>
        <span className="hidden border-l border-slate-200 pl-2.5 text-slate-500 sm:inline">Weather risk planner</span>
      </Link>
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5 text-xs text-slate-500" role="status">
          <span className={`h-2 w-2 rounded-full ${status.dot}`} />
          {status.text}
        </span>
        <Link
          to="/"
          className="flex h-7 items-center gap-1.5 rounded-md border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M8 3v10M3 8h10" />
          </svg>
          New trip
        </Link>
      </div>
    </header>
  );
}
