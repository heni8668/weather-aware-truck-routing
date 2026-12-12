"""Corridor weather heatmap: risk intensity for every grid point, hours 0–48.

All 49 frames are returned in one payload so the UI slider never waits on
the network.
"""

from datetime import datetime, timedelta, timezone

from .geo import corridor_grid, decode_polyline
from .risk import risk_intensity
from .weather import WeatherClient, conditions_at

FORECAST_HOURS = 48
# Each point is one weather API call on the free tier; the heatmap layer
# smooths between points, so 150 still reads as a continuous field.
MAX_POINTS = 150


def build_heatmap(polylines: list[str], departure: datetime, load_lb: float, weather_client: WeatherClient) -> dict:
    routes = [decode_polyline(p) for p in polylines if p]
    points = corridor_grid(routes, max_points=MAX_POINTS)

    start = departure.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    times = [start + timedelta(hours=h) for h in range(FORECAST_HOURS + 1)]
    series = weather_client.hourly(points, start, times[-1])

    values = [
        [round(risk_intensity(conditions_at(s, t), load_lb), 2) for s in series]
        for t in times
    ]
    return {
        "points": [[lat, lng] for lat, lng in points],
        "times": [t.isoformat() for t in times],
        "values": values,
    }
