"""MET Norway Locationforecast client: the fallback weather source.

Free, global and keyless. Its limits are per application (identified by the
User-Agent), not per IP address, so it keeps working when Open-Meteo's
per-IP quota is used up on shared hosting.

Differences from Open-Meteo, handled here:
- One request per location (no batching), so fewer forecast cells are used.
- Hourly steps for about 2.5 days, then 6-hour steps. A 6-hour precipitation
  total is spread evenly over its hours.
- Precipitation is reported for the period *after* each timestamp; it is moved
  to the timestamp that ends the period, matching Open-Meteo's convention.
- No snowfall field: precipitation at or below freezing counts as snow at a
  10:1 snow-to-water ratio (an estimate).
- No gusts outside the Nordic region: sustained wind is used instead.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import requests
from django.core.cache import cache

from .errors import UpstreamError
from .geo import LatLng
from .weather import HourlySeries, _snap_within_budget

logger = logging.getLogger(__name__)

FORECAST_URL = "https://api.met.no/weatherapi/locationforecast/2.0/complete"
DEFAULT_USER_AGENT = "weather-aware-truck-routing/1.0"
# One request per cell: keep the count modest and the request rate polite.
MAX_LOCATIONS = 150
MAX_PARALLEL_REQUESTS = 8
MPH_PER_MS = 2.236936
MM_PER_INCH = 25.4
SNOW_TO_WATER_RATIO = 10.0
FREEZING_F = 32.0


def _c_to_f(celsius: float) -> float:
    return celsius * 9 / 5 + 32


def _precip_rate_in(data: dict) -> float:
    """Precipitation rate (in/hr) for the period after a timestamp."""
    if "next_1_hours" in data:
        return data["next_1_hours"]["details"].get("precipitation_amount", 0.0) / MM_PER_INCH
    if "next_6_hours" in data:
        return data["next_6_hours"]["details"].get("precipitation_amount", 0.0) / 6 / MM_PER_INCH
    return 0.0


def _parse(payload: dict) -> HourlySeries:
    timeseries = payload["properties"]["timeseries"]
    times, wind, gust, temp, rate_after = [], [], [], [], []
    for entry in timeseries:
        details = entry["data"]["instant"]["details"]
        times.append(datetime.fromisoformat(entry["time"].replace("Z", "+00:00")).astimezone(timezone.utc))
        w = details.get("wind_speed", 0.0) * MPH_PER_MS
        wind.append(w)
        g = details.get("wind_speed_of_gust")
        gust.append(g * MPH_PER_MS if g is not None else w)
        temp.append(_c_to_f(details.get("air_temperature", 0.0)))
        rate_after.append(_precip_rate_in(entry["data"]))

    # Value at index k = rate over the period ending at times[k].
    rate_before = rate_after[:1] + rate_after[:-1]
    rain, snow = [], []
    for k, rate in enumerate(rate_before):
        # Phase from the temperature at the start of the period.
        cold = temp[max(k - 1, 0)] <= FREEZING_F
        rain.append(0.0 if cold else rate)
        snow.append(rate * SNOW_TO_WATER_RATIO if cold else 0.0)

    return HourlySeries(
        times=times,
        wind_mph=wind,
        gust_mph=gust,
        rain_in=rain,
        snow_in=snow,
        temp_f=temp,
        weather_code=[0] * len(times),
    )


class MetNorwayClient:
    def __init__(
        self,
        session: requests.Session | None = None,
        timeout: float = 15,
        user_agent: str = DEFAULT_USER_AGENT,
    ):
        self.session = session or requests.Session()
        self.timeout = timeout
        self.user_agent = user_agent

    def hourly(self, points: list[LatLng], start: datetime, end: datetime) -> list[HourlySeries]:
        """Forecast series for each point (same order). A series covers the whole
        forecast; times outside it clamp to its ends in conditions_at."""
        cells = _snap_within_budget(points, MAX_LOCATIONS)
        by_cell: dict[LatLng, HourlySeries] = {}
        missing = []
        for cell in dict.fromkeys(cells):
            cached = cache.get(self._cache_key(cell))
            if cached is not None:
                by_cell[cell] = cached
            else:
                missing.append(cell)

        if missing:
            with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL_REQUESTS, len(missing))) as pool:
                for cell, series in zip(missing, pool.map(self._fetch, missing)):
                    by_cell[cell] = series
                    cache.set(self._cache_key(cell), series)

        return [by_cell[cell] for cell in cells]

    @staticmethod
    def _cache_key(cell: LatLng) -> str:
        return f"met:{cell[0]:.2f}:{cell[1]:.2f}"

    def _fetch(self, cell: LatLng) -> HourlySeries:
        params = {"lat": f"{cell[0]:.2f}", "lon": f"{cell[1]:.2f}"}
        try:
            response = self.session.get(
                FORECAST_URL, params=params, headers={"User-Agent": self.user_agent}, timeout=self.timeout
            )
        except requests.RequestException as exc:
            logger.warning("MET Norway request failed: %s", exc)
            raise UpstreamError("The backup weather service is unreachable.") from exc
        if response.status_code >= 400:
            logger.error("MET Norway error %s: %s", response.status_code, response.text[:300])
            raise UpstreamError(f"The backup weather service returned an error ({response.status_code}).")
        try:
            return _parse(response.json())
        except (KeyError, TypeError, ValueError) as exc:
            raise UpstreamError("The backup weather service returned an unexpected response.") from exc
