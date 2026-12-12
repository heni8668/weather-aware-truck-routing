"""Trip planning: routes → checkpoints → ETAs → weather → risk → recommendation.

Checkpoint "miles" are in the routing service's distance (what the driver's
odometer shows). They are mapped onto the decoded polyline proportionally,
because a simplified polyline is slightly shorter than the road.
"""

from bisect import bisect_left
from datetime import datetime, timedelta, timezone
from itertools import accumulate
from math import ceil

from .geo import KM_PER_MILE, LatLng, checkpoint_miles, cumulative_miles, point_at_mile, stretch_miles
from .heatmap import FORECAST_HOURS
from .google_routes import Route, RoutesClient, get_three_routes
from .recommend import recommend, summarize
from .risk import assess
from .weather import WeatherClient, conditions_at, floor_hour

INTERVALS = (10, 25, 50)
METERS_PER_MILE = KM_PER_MILE * 1000
# Weather window: from the departure hour to at least the heatmap's +48 h (or
# one hour past the slowest arrival), so checkpoints and heatmap share cache.
WINDOW_PADDING_S = 3600


def route_miles(route: Route) -> float:
    return route.distance_m / METERS_PER_MILE


def eta_at_mile(route: Route, mile: float, departure: datetime) -> datetime:
    """Arrival time at `mile`, interpolated within the route's steps."""
    total_miles = route_miles(route)
    if total_miles <= 0:
        return departure
    fraction = min(max(mile / total_miles, 0.0), 1.0)

    step_distances = [s.distance_m for s in route.steps]
    if not step_distances or sum(step_distances) <= 0:
        return departure + timedelta(seconds=route.duration_s * fraction)

    target = fraction * sum(step_distances)
    cum_dist = list(accumulate(step_distances))
    cum_time = list(accumulate(s.duration_s for s in route.steps))
    i = min(bisect_left(cum_dist, target), len(cum_dist) - 1)
    dist_before = cum_dist[i - 1] if i else 0.0
    time_before = cum_time[i - 1] if i else 0.0
    step = route.steps[i]
    within = (target - dist_before) / step.distance_m if step.distance_m else 0.0
    return departure + timedelta(seconds=time_before + within * step.duration_s)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def plan_trip(
    origin: LatLng,
    destination: LatLng,
    departure: datetime,
    load_lb: float,
    routes_client: RoutesClient,
    weather_client: WeatherClient,
) -> dict:
    routes = get_three_routes(routes_client, origin, destination, departure)

    # 1. Checkpoint positions per interval, and the union we need weather for.
    positions: dict[str, dict[int, list[float]]] = {}
    samples: dict[str, dict[float, tuple[LatLng, datetime]]] = {}
    for route in routes:
        miles = route_miles(route)
        cum = cumulative_miles(route.points)
        scale = cum[-1] / miles if miles else 0.0
        positions[route.id] = {iv: checkpoint_miles(miles, iv) for iv in INTERVALS}
        unique = sorted({m for ps in positions[route.id].values() for m in ps})
        samples[route.id] = {
            m: (point_at_mile(route.points, cum, m * scale), eta_at_mile(route, m, departure)) for m in unique
        }

    # 2. One weather request window for the whole trip.
    keys = [(route_id, m) for route_id, by_mile in samples.items() for m in by_mile]
    points = [samples[route_id][m][0] for route_id, m in keys]
    longest = max(r.duration_s for r in routes)
    start = floor_hour(departure)
    hours = max(FORECAST_HOURS, ceil((longest + WINDOW_PADDING_S) / 3600) + 1)
    series = weather_client.hourly(points, start, start + timedelta(hours=hours))

    # 3. Risk at every sampled checkpoint.
    checkpoint_data: dict[tuple[str, float], dict] = {}
    for (route_id, m), s in zip(keys, series):
        point, eta = samples[route_id][m]
        conditions = conditions_at(s, eta)
        risk = assess(conditions, load_lb)
        checkpoint_data[(route_id, m)] = {
            "mile": round(m, 1),
            "lat": round(point[0], 5),
            "lng": round(point[1], 5),
            "eta": _iso(eta),
            "level": int(risk.level),
            "level_label": risk.level.label,
            "drivers": risk.drivers,
            "wind_mph": round(conditions.wind_mph, 1),
            "gust_mph": round(conditions.gust_mph, 1),
            "rain_in_hr": round(conditions.rain_in_hr, 2),
            "snow_in_hr": round(conditions.snow_in_hr, 2),
            "temp_f": round(conditions.temp_f, 1),
            "weather_code": conditions.weather_code,
            "_level": risk.level,
        }

    # 4. Per interval: checkpoints with stretches, summaries, recommendation.
    labels = {r.id: r.label for r in routes}
    intervals = {}
    for iv in INTERVALS:
        checkpoints, summaries = {}, []
        for route in routes:
            ps = positions[route.id][iv]
            stretches = stretch_miles(ps)
            rows = [checkpoint_data[(route.id, m)] for m in ps]
            checkpoints[route.id] = [
                {**{k: v for k, v in row.items() if k != "_level"}, "stretch_miles": round(st, 2)}
                for row, st in zip(rows, stretches)
            ]
            summaries.append(
                summarize(route.id, [row["_level"] for row in rows], ps, route_miles(route), int(route.duration_s))
            )
        intervals[str(iv)] = {
            "checkpoints": checkpoints,
            "summaries": {s.route_id: s.to_dict() for s in summaries},
            "recommendation": recommend(summaries, labels).to_dict(),
        }

    return {
        "generated_at": _iso(datetime.now(timezone.utc)),
        "routes": [
            {
                "id": r.id,
                "label": r.label,
                "description": r.description,
                "polyline": r.encoded_polyline,
                "distance_miles": round(route_miles(r), 1),
                "duration_s": int(r.duration_s),
            }
            for r in routes
        ],
        "intervals": intervals,
    }
