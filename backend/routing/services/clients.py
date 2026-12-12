"""Factories for upstream clients — the seam tests replace with fakes."""

from django.conf import settings

from .errors import UpstreamError
from .google_routes import RoutesClient
from .met_norway import DEFAULT_USER_AGENT, MetNorwayClient
from .weather import WeatherClient
from .weather_fallback import FallbackWeatherClient


def get_routes_client() -> RoutesClient:
    if not settings.GOOGLE_MAPS_API_KEY:
        raise UpstreamError("Routing is not configured: GOOGLE_MAPS_API_KEY is missing on the server.")
    return RoutesClient(settings.GOOGLE_MAPS_API_KEY)


def get_weather_client() -> FallbackWeatherClient:
    """Open-Meteo, falling back to MET Norway when it fails (e.g. its per-IP
    daily quota is used up on shared hosting)."""
    user_agent = getattr(settings, "MET_NORWAY_USER_AGENT", "") or DEFAULT_USER_AGENT
    return FallbackWeatherClient(WeatherClient(), MetNorwayClient(user_agent=user_agent))
