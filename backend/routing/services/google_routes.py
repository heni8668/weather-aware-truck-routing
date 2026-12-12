"""Google Routes API client with a "three distinct routes" guarantee.

Google returns at most three routes and, on long trips, often only one. When it
returns fewer than three, we ask again in parallel with route modifiers (avoid
highways / tolls / ferries) and with "detours" that pass through a point either
side of the straight line at mid-trip, then keep only routes that are
meaningfully different.
"""

import logging
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from math import cos, radians

import requests

from .errors import NoRouteFound, UpstreamError
from .geo import KM_PER_DEG_LAT, KM_PER_DEG_LNG_EQUATOR, KM_PER_MILE, LatLng, cumulative_miles, decode_polyline

logger = logging.getLogger(__name__)

COMPUTE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
FIELD_MASK = ",".join(
    [
        "routes.distanceMeters",
        "routes.duration",
        "routes.polyline.encodedPolyline",
        "routes.description",
        "routes.legs.steps.distanceMeters",
        "routes.legs.steps.staticDuration",
    ]
)
TOP_UP_MODIFIERS = [{"avoidHighways": True}, {"avoidTolls": True}, {"avoidFerries": True}]
# How far a detour's pass-through point sits from the straight line, as a share
# of the trip's straight-line length. 15% adds roughly 5% to the distance.
DETOUR_OFFSET_RATIO = 0.15
MAX_ROUTES = 3
ROUTE_IDS = "ABC"


@dataclass
class Step:
    distance_m: float
    duration_s: float


@dataclass
class Route:
    id: str
    label: str
    description: str
    encoded_polyline: str
    points: list[LatLng]
    distance_m: float
    duration_s: float
    steps: list[Step]


def _seconds(value: str | None) -> float:
    match = re.fullmatch(r"([\d.]+)s", value or "")
    return float(match.group(1)) if match else 0.0


def _parse_route(raw: dict) -> Route:
    encoded = raw.get("polyline", {}).get("encodedPolyline", "")
    duration = _seconds(raw.get("duration"))
    raw_steps = [s for leg in raw.get("legs", []) for s in leg.get("steps", [])]
    steps = [Step(s.get("distanceMeters", 0), _seconds(s.get("staticDuration"))) for s in raw_steps]

    # Steps carry traffic-free durations; scale them so they add up to the
    # traffic-aware total while keeping slow/fast stretches in proportion.
    static_total = sum(s.duration_s for s in steps)
    if static_total > 0:
        factor = duration / static_total
        steps = [Step(s.distance_m, s.duration_s * factor) for s in steps]
    else:
        steps = [Step(s.distance_m, 0.0) for s in steps]

    return Route(
        id="",
        label="",
        description=raw.get("description", ""),
        encoded_polyline=encoded,
        points=decode_polyline(encoded),
        distance_m=float(raw.get("distanceMeters", 0)),
        duration_s=duration,
        steps=steps,
    )


def _rfc3339(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


class RoutesClient:
    def __init__(self, api_key: str, session: requests.Session | None = None, timeout: float = 15):
        self.api_key = api_key
        self.session = session or requests.Session()
        self.timeout = timeout

    def compute(
        self,
        origin: LatLng,
        destination: LatLng,
        departure: datetime,
        *,
        alternatives: bool = True,
        modifiers: dict | None = None,
        via: LatLng | None = None,
    ) -> list[Route]:
        body: dict = {
            "origin": {"location": {"latLng": {"latitude": origin[0], "longitude": origin[1]}}},
            "destination": {
                "location": {"latLng": {"latitude": destination[0], "longitude": destination[1]}}
            },
            "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_AWARE",
            "computeAlternativeRoutes": alternatives,
            "units": "IMPERIAL",
        }
        if modifiers:
            body["routeModifiers"] = modifiers
        if via:
            body["intermediates"] = [
                {"location": {"latLng": {"latitude": via[0], "longitude": via[1]}}, "via": True}
            ]
        # Google rejects departure times in the past; omitting it means "now".
        if departure >= datetime.now(timezone.utc) + timedelta(minutes=1):
            body["departureTime"] = _rfc3339(departure)

        headers = {"X-Goog-Api-Key": self.api_key, "X-Goog-FieldMask": FIELD_MASK}
        try:
            response = self.session.post(COMPUTE_ROUTES_URL, json=body, headers=headers, timeout=self.timeout)
        except requests.RequestException as exc:
            logger.warning("Routes API request failed: %s", exc)
            raise UpstreamError("The routing service is unreachable. Please try again.") from exc

        if response.status_code in (401, 403):
            logger.error("Routes API rejected the key: %s", response.text[:500])
            raise UpstreamError(
                "The routing service rejected our API key. Check GOOGLE_MAPS_API_KEY "
                "and that the Routes API is enabled."
            )
        if response.status_code >= 400:
            logger.error("Routes API error %s: %s", response.status_code, response.text[:500])
            raise UpstreamError(f"The routing service returned an error ({response.status_code}).")

        raw_routes = response.json().get("routes") or []
        routes = [_parse_route(r) for r in raw_routes if r.get("polyline")]
        if not routes:
            raise NoRouteFound("No drivable route found between these locations.")
        return routes


def _fraction_near(a: list[LatLng], b: list[LatLng], within_km: float) -> float:
    """Share of a's points (sampled ~every 2 km) lying within `within_km` of b."""
    lat0 = radians((a[0][0] + a[-1][0]) / 2)
    kx, ky = KM_PER_DEG_LNG_EQUATOR * cos(lat0), KM_PER_DEG_LAT

    buckets: dict[tuple[int, int], list[tuple[float, float]]] = {}
    for lat, lng in b:
        x, y = lng * kx, lat * ky
        buckets.setdefault((int(x // within_km), int(y // within_km)), []).append((x, y))

    cum = cumulative_miles(a)
    sampled, next_km = [], 0.0
    for p, miles in zip(a, cum):
        if miles * KM_PER_MILE >= next_km:
            sampled.append(p)
            next_km += 2.0

    def near(lat: float, lng: float) -> bool:
        x, y = lng * kx, lat * ky
        bx, by = int(x // within_km), int(y // within_km)
        return any(
            (vx - x) ** 2 + (vy - y) ** 2 <= within_km**2
            for dx in (-1, 0, 1)
            for dy in (-1, 0, 1)
            for vx, vy in buckets.get((bx + dx, by + dy), ())
        )

    return sum(near(lat, lng) for lat, lng in sampled) / len(sampled)


def are_similar(a: list[LatLng], b: list[LatLng], within_km: float = 1.0, ratio: float = 0.85) -> bool:
    if not a or not b:
        return False
    return _fraction_near(a, b, within_km) >= ratio and _fraction_near(b, a, within_km) >= ratio


def _add_distinct(kept: list[Route], candidates: list[Route]) -> None:
    for candidate in candidates:
        if len(kept) >= MAX_ROUTES:
            return
        if not any(are_similar(candidate.points, k.points) for k in kept):
            kept.append(candidate)


def detour_points(origin: LatLng, destination: LatLng, ratio: float = DETOUR_OFFSET_RATIO) -> list[LatLng]:
    """Two points either side of the straight line at its midpoint."""
    lat0 = radians((origin[0] + destination[0]) / 2)
    kx, ky = KM_PER_DEG_LNG_EQUATOR * cos(lat0), KM_PER_DEG_LAT
    mid_lat, mid_lng = (origin[0] + destination[0]) / 2, (origin[1] + destination[1]) / 2
    dx, dy = (destination[1] - origin[1]) * kx, (destination[0] - origin[0]) * ky
    # Perpendicular to (dx, dy), scaled to `ratio` of the trip length.
    px, py = -dy * ratio, dx * ratio
    return [(mid_lat + sign * py / ky, mid_lng + sign * px / kx) for sign in (1, -1)]


def get_three_routes(client: RoutesClient, origin: LatLng, destination: LatLng, departure: datetime) -> list[Route]:
    routes: list[Route] = []
    _add_distinct(routes, client.compute(origin, destination, departure, alternatives=True))

    if len(routes) < MAX_ROUTES:

        # Modifiers first (they follow real alternative roads), then detours.
        variants = [{"modifiers": m} for m in TOP_UP_MODIFIERS]
        variants += [{"via": p} for p in detour_points(origin, destination)]

        def variant(options: dict) -> list[Route]:
            try:
                return client.compute(origin, destination, departure, alternatives=False, **options)
            except (UpstreamError, NoRouteFound) as exc:
                logger.info("Top-up variant %s gave no route: %s", options, exc)
                return []

        with ThreadPoolExecutor(max_workers=len(variants)) as pool:
            for candidates in pool.map(variant, variants):
                _add_distinct(routes, candidates)

    if len(routes) < MAX_ROUTES:
        logger.info("Only %d distinct route(s) available", len(routes))

    routes.sort(key=lambda r: r.duration_s)
    for route_id, route in zip(ROUTE_IDS, routes):
        route.id, route.label = route_id, f"Route {route_id}"
    return routes
