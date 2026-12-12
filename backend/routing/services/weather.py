"""Open-Meteo hourly forecast client (no API key needed).

Many coordinates go in one request. The free tier counts every location as
one API call (about 600/min, 5,000/h, 10,000/day), so coordinates are snapped
to a 0.2° grid (~20 km, close to the forecast models' 2-day resolution):
nearby checkpoints share one forecast cell and one cache entry, while each
checkpoint still reads the hour of its own ETA.
"""

import logging
import time
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import requests
from django.core.cache import cache

from .errors import UpstreamError
from .geo import LatLng
from .risk import Conditions

logger = logging.getLogger(__name__)

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY_VARS = "temperature_2m,rain,showers,snowfall,wind_speed_10m,wind_gusts_10m,weather_code"
GRID_DEG = 0.2
# Locations per trip request stay under the free tier's ~600/min. Trips that
# need more cells (e.g. coast to coast) get a coarser grid instead of a 429.
MAX_LOCATIONS = 350
GRID_STEPS_DEG = (0.2, 0.3, 0.5, 0.75, 1.0, 1.5, 2.0)
CM_PER_INCH = 2.54
MAX_PARALLEL_BATCHES = 4
RETRY_DELAY_S = 1.5
RATE_LIMITED = 429


@dataclass
class HourlySeries:
    times: list[datetime]
    wind_mph: list[float]
    gust_mph: list[float]
    rain_in: list[float]
    snow_in: list[float]
    temp_f: list[float]
    weather_code: list[int]


def _snap(point: LatLng, grid: float = GRID_DEG) -> LatLng:
    return (round(round(point[0] / grid) * grid, 2), round(round(point[1] / grid) * grid, 2))


def _snap_within_budget(points: list[LatLng], max_locations: int = MAX_LOCATIONS) -> list[LatLng]:
    """Snap to the finest grid whose distinct cells fit max_locations."""
    for grid in GRID_STEPS_DEG:
        cells = [_snap(p, grid) for p in points]
        if len(set(cells)) <= max_locations:
            return cells
    return cells


def floor_hour(dt: datetime) -> datetime:
    return dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)


def _ceil_hour(dt: datetime) -> datetime:
    floored = floor_hour(dt)
    return floored if floored == dt.astimezone(timezone.utc) else floored + timedelta(hours=1)


def _hour_param(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M")


def _values(hourly: dict, key: str) -> list[float]:
    return [float(v) if v is not None else 0.0 for v in hourly.get(key, [])]


def _parse(entry: dict) -> HourlySeries:
    hourly = entry["hourly"]
    snow = _values(hourly, "snowfall")
    if entry.get("hourly_units", {}).get("snowfall") == "cm":
        snow = [v / CM_PER_INCH for v in snow]
    rain = [r + s for r, s in zip(_values(hourly, "rain"), _values(hourly, "showers"))]
    return HourlySeries(
        times=[datetime.fromisoformat(t).replace(tzinfo=timezone.utc) for t in hourly["time"]],
        wind_mph=_values(hourly, "wind_speed_10m"),
        gust_mph=_values(hourly, "wind_gusts_10m"),
        rain_in=rain,
        snow_in=snow,
        temp_f=_values(hourly, "temperature_2m"),
        weather_code=[int(v) for v in _values(hourly, "weather_code")],
    )


class WeatherClient:
    def __init__(self, session: requests.Session | None = None, timeout: float = 15, batch_size: int = 100):
        self.session = session or requests.Session()
        self.timeout = timeout
        self.batch_size = batch_size

    def hourly(self, points: list[LatLng], start: datetime, end: datetime) -> list[HourlySeries]:
        """Hourly series for each point (same order), covering [start, end]."""
        start_h, end_h = floor_hour(start), _ceil_hour(end)
        window = f"{_hour_param(start_h)}|{_hour_param(end_h)}"

        cells = _snap_within_budget(points)
        by_cell: dict[LatLng, HourlySeries] = {}
        missing: list[LatLng] = []
        for cell in dict.fromkeys(cells):
            cached = cache.get(self._cache_key(cell, window))
            if cached is not None:
                by_cell[cell] = cached
            else:
                missing.append(cell)

        batches = [missing[i : i + self.batch_size] for i in range(0, len(missing), self.batch_size)]
        if batches:
            with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL_BATCHES, len(batches))) as pool:
                for batch, series_list in zip(batches, pool.map(lambda b: self._fetch(b, start_h, end_h), batches)):
                    for cell, series in zip(batch, series_list):
                        by_cell[cell] = series
                        cache.set(self._cache_key(cell, window), series)

        return [by_cell[cell] for cell in cells]

    @staticmethod
    def _cache_key(cell: LatLng, window: str) -> str:
        return f"wx:{cell[0]:.2f}:{cell[1]:.2f}:{window}"

    def _get(self, params: dict):
        """GET with one retry on a network error (dropped connection, slow handshake)."""
        try:
            return self.session.get(FORECAST_URL, params=params, timeout=self.timeout)
        except requests.RequestException as exc:
            logger.warning("Open-Meteo request failed, retrying once: %s", exc)
        time.sleep(RETRY_DELAY_S)
        try:
            return self.session.get(FORECAST_URL, params=params, timeout=self.timeout)
        except requests.RequestException as exc:
            logger.warning("Open-Meteo request failed: %s", exc)
            raise UpstreamError("The weather service is unreachable. Please try again.") from exc

    def _fetch(self, cells: list[LatLng], start_h: datetime, end_h: datetime) -> list[HourlySeries]:
        params = {
            "latitude": ",".join(f"{lat:.2f}" for lat, _ in cells),
            "longitude": ",".join(f"{lng:.2f}" for _, lng in cells),
            "hourly": HOURLY_VARS,
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "temperature_unit": "fahrenheit",
            "timezone": "GMT",
            "start_hour": _hour_param(start_h),
            "end_hour": _hour_param(end_h),
        }
        response = self._get(params)
        if response.status_code == RATE_LIMITED:
            time.sleep(RETRY_DELAY_S)
            response = self._get(params)
        if response.status_code == RATE_LIMITED:
            logger.warning("Open-Meteo rate limit: %s", response.text[:300])
            raise UpstreamError("The weather service is busy (rate limit). Please try again in a minute.")
        if response.status_code >= 400:
            logger.error("Open-Meteo error %s: %s", response.status_code, response.text[:500])
            raise UpstreamError(f"The weather service returned an error ({response.status_code}).")

        payload = response.json()
        entries = payload if isinstance(payload, list) else [payload]
        if len(entries) != len(cells):
            raise UpstreamError("The weather service returned an unexpected response.")
        return [_parse(entry) for entry in entries]


def _lerp(values: list[float], i: int, j: int, t: float) -> float:
    return values[i] + (values[j] - values[i]) * t


def conditions_at(series: HourlySeries, t: datetime) -> Conditions:
    """Weather the truck meets at time t.

    Wind/gust/temperature are interpolated between hours. Precipitation in
    Open-Meteo is the total of the preceding hour, so we use the hour ending at
    or after t.
    """
    times = series.times
    t = t.astimezone(timezone.utc)
    last = len(times) - 1

    i = max(0, min(bisect_right(times, t) - 1, last))  # hour at or before t
    j = min(i + 1, last)
    span = (times[j] - times[i]).total_seconds()
    frac = 0.0 if span == 0 or t <= times[i] else min(1.0, (t - times[i]).total_seconds() / span)

    bucket = i if t <= times[i] else j

    return Conditions(
        wind_mph=_lerp(series.wind_mph, i, j, frac),
        gust_mph=_lerp(series.gust_mph, i, j, frac),
        rain_in_hr=series.rain_in[bucket],
        snow_in_hr=series.snow_in[bucket],
        temp_f=_lerp(series.temp_f, i, j, frac),
        weather_code=series.weather_code[bucket],
    )
