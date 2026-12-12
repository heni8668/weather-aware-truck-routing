"""Factories for upstream clients — the seam tests replace with fakes."""

from django.conf import settings

from .errors import UpstreamError
from .google_routes import RoutesClient
from .weather import WeatherClient


def get_routes_client() -> RoutesClient:
    if not settings.GOOGLE_MAPS_API_KEY:
        raise UpstreamError("Routing is not configured: GOOGLE_MAPS_API_KEY is missing on the server.")
    return RoutesClient(settings.GOOGLE_MAPS_API_KEY)


def get_weather_client() -> WeatherClient:
    return WeatherClient()
