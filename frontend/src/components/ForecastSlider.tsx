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
    <div className="flex h-14 shrink-0 items-center gap-3 border-t border-slate-200 bg-white px-3" aria-label="Forecast timeline">
      <div className="hidden w-28 shrink-0 2xl:block">
        <div className="label">Forecast</div>
        <div className="text-[11px] text-slate-500">Corridor risk, 0–48 h</div>
      </div>

      {error ? (
        <p className="flex-1 text-xs text-red-600">{error}</p>
      ) : loading || !times ? (
        <div className="flex flex-1 items-center gap-3" aria-live="polite">
          <div className="skeleton h-1 flex-1 rounded-full" />
          <span className="text-xs text-slate-500">Loading 48-hour forecast…</span>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={playing ? "Pause forecast animation" : "Play forecast animation"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            {playing ? (
              <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor" aria-hidden>
                <path d="M5 4h3v12H5zM12 4h3v12h-3z" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" className="h-3 w-3 translate-x-px" fill="currentColor" aria-hidden>
                <path d="M6 4l10 6-10 6z" />
              </svg>
            )}
          </button>
          <div className="min-w-0 flex-1">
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
            <div className="num mt-0.5 flex justify-between text-[10px] text-slate-400">
              <span>Departure</span>
              <span className="hidden 2xl:inline">+12 h</span>
              <span>+24 h</span>
              <span className="hidden 2xl:inline">+36 h</span>
              <span>+48 h</span>
            </div>
          </div>
          <div className="num w-[88px] shrink-0 text-right leading-4">
            <div className="font-semibold text-slate-900">+{hour} h</div>
            <div className="text-[11px] text-slate-500">{formatDateTime(times[hour])}</div>
          </div>
        </>
      )}

      <label className="flex shrink-0 cursor-pointer items-center gap-2 border-l border-slate-200 pl-3 text-xs text-slate-600">
        <span className="relative inline-flex">
          <input type="checkbox" checked={showHeatmap} onChange={onToggleHeatmap} className="peer sr-only" />
          <span className="h-4 w-7 rounded-full bg-slate-300 transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/30" />
          <span className="absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow transition peer-checked:translate-x-3" />
        </span>
        Heatmap
      </label>
    </div>
  );
}
