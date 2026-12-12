"""Weather with a backup source: Open-Meteo first, MET Norway if it fails."""

import logging
from datetime import datetime
from typing import Protocol

from .errors import UpstreamError
from .geo import LatLng
from .weather import HourlySeries

logger = logging.getLogger(__name__)


class WeatherSource(Protocol):
    def hourly(self, points: list[LatLng], start: datetime, end: datetime) -> list[HourlySeries]: ...


class FallbackWeatherClient:
    def __init__(self, primary: WeatherSource, fallback: WeatherSource):
        self.primary = primary
        self.fallback = fallback

    def hourly(self, points: list[LatLng], start: datetime, end: datetime) -> list[HourlySeries]:
        try:
            return self.primary.hourly(points, start, end)
        except UpstreamError as exc:
            logger.warning("Primary weather source failed (%s); using the backup source", exc)
        try:
            return self.fallback.hourly(points, start, end)
        except UpstreamError as exc:
            logger.error("Backup weather source failed too: %s", exc)
            raise UpstreamError("Weather data is unavailable right now. Please try again in a few minutes.") from exc
