import { useEffect } from "react";
import { formatDateTime } from "../lib/format";

interface Props {
  times: string[] | undefined;
  loading: boolean;
  error: string | null;
  hour: number;
  onChange: (hour: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
}

const PLAY_STEP_MS = 400;

export default function ForecastSlider({
  times,
  loading,
  error,
  hour,
  onChange,
  playing,
  onTogglePlay,
  showHeatmap,
  onToggleHeatmap,
}: Props) {
  const maxHour = times ? times.length - 1 : 48;

  useEffect(() => {
    if (!playing || !times) return;
    const timer = setInterval(() => onChange((hour + 1) % times.length), PLAY_STEP_MS);
    return () => clearInterval(timer);
  }, [playing, hour, times, onChange]);

  return (
    <div className="pointer-events-auto w-full max-w-xl rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-semibold text-slate-800">Weather forecast</span>
        <label className="flex cursor-pointer items-center gap-1.5 text-slate-600">
          <input type="checkbox" checked={showHeatmap} onChange={onToggleHeatmap} className="accent-orange-500" />
          Heatmap
        </label>
      </div>

      {error ? (
        <p className="mt-2 text-xs text-red-600">{error}</p>
      ) : loading || !times ? (
        <div className="mt-3 space-y-2" aria-live="polite">
          <div className="skeleton h-1.5 w-full rounded-full" />
          <p className="text-[11px] text-slate-500">Loading 48-hour corridor forecast…</p>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={playing ? "Pause forecast animation" : "Play forecast animation"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white hover:bg-slate-700"
          >
            {playing ? (
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                <path d="M5 4h3v12H5zM12 4h3v12h-3z" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 translate-x-px" fill="currentColor" aria-hidden>
                <path d="M6 4l10 6-10 6z" />
              </svg>
            )}
          </button>
          <div className="flex-1">
            <input
              type="range"
              className="slider"
              min={0}
              max={maxHour}
              step={1}
              value={hour}
              onChange={(e) => onChange(Number(e.target.value))}
              aria-label="Hours after departure"
              aria-valuetext={`${hour} hours after departure, ${formatDateTime(times[hour])}`}
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>Departure</span>
              <span>+24 h</span>
              <span>+48 h</span>
            </div>
          </div>
          <div className="w-24 shrink-0 text-right">
            <div className="text-sm font-semibold text-slate-900 tabular-nums">+{hour} h</div>
            <div className="text-[11px] text-slate-500">{formatDateTime(times[hour])}</div>
          </div>
        </div>
      )}
    </div>
  );
}
