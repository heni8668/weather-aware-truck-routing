"""Geometry helpers: polylines, distances, checkpoints and the heatmap corridor.

Points are (lat, lng) tuples in degrees throughout the backend.
"""

from bisect import bisect_left
from math import asin, cos, radians, sin, sqrt

LatLng = tuple[float, float]

EARTH_RADIUS_MILES = 3958.8
KM_PER_MILE = 1.609344
KM_PER_DEG_LAT = 110.574
KM_PER_DEG_LNG_EQUATOR = 111.320

# A route end closer than this to the previous checkpoint replaces it instead of
# adding a near-duplicate checkpoint (e.g. 50.02 mi with a 25 mi interval).
MIN_FINAL_GAP_MILES = 0.5


def decode_polyline(encoded: str) -> list[LatLng]:
    """Decode a Google encoded polyline (precision 5)."""
    points: list[LatLng] = []
    index = lat = lng = 0
    while index < len(encoded):
        deltas = []
        for _ in range(2):
            shift = result = 0
            while True:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            deltas.append(~(result >> 1) if result & 1 else result >> 1)
        lat += deltas[0]
        lng += deltas[1]
        points.append((lat / 1e5, lng / 1e5))
    return points


def haversine_miles(a: LatLng, b: LatLng) -> float:
    lat1, lng1, lat2, lng2 = map(radians, (a[0], a[1], b[0], b[1]))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
    return 2 * EARTH_RADIUS_MILES * asin(sqrt(h))


def cumulative_miles(points: list[LatLng]) -> list[float]:
    cum = [0.0] * len(points)
    for i in range(1, len(points)):
        cum[i] = cum[i - 1] + haversine_miles(points[i - 1], points[i])
    return cum


def point_at_mile(points: list[LatLng], cum: list[float], mile: float) -> LatLng:
    """Point at a given distance along the line, linearly interpolated."""
    if mile <= 0 or len(points) == 1:
        return points[0]
    if mile >= cum[-1]:
        return points[-1]
    i = bisect_left(cum, mile)
    span = cum[i] - cum[i - 1]
    t = (mile - cum[i - 1]) / span if span else 0.0
    (lat1, lng1), (lat2, lng2) = points[i - 1], points[i]
    return (lat1 + (lat2 - lat1) * t, lng1 + (lng2 - lng1) * t)


def checkpoint_miles(total_miles: float, interval: float) -> list[float]:
    """Checkpoint positions: start, every `interval` miles, and the destination."""
    positions = [0.0]
    mile = interval
    while mile < total_miles:
        positions.append(float(mile))
        mile += interval
    if len(positions) > 1 and total_miles - positions[-1] < MIN_FINAL_GAP_MILES:
        positions[-1] = float(total_miles)
    else:
        positions.append(float(total_miles))
    return positions


def stretch_miles(positions: list[float]) -> list[float]:
    """Miles each checkpoint represents: midpoint to previous → midpoint to next."""
    n = len(positions)
    stretches = []
    for i in range(n):
        start = positions[0] if i == 0 else (positions[i - 1] + positions[i]) / 2
        end = positions[-1] if i == n - 1 else (positions[i] + positions[i + 1]) / 2
        stretches.append(end - start)
    return stretches


def _thin(points: list[LatLng], min_km: float) -> list[LatLng]:
    kept = [points[0]]
    for p in points[1:]:
        if haversine_miles(kept[-1], p) * KM_PER_MILE >= min_km:
            kept.append(p)
    return kept


def corridor_grid(
    routes: list[list[LatLng]],
    buffer_km: float = 30,
    max_distance_km: float = 40,
    max_points: int = 400,
) -> list[LatLng]:
    """Regular grid of points covering the area around the routes.

    Uses a local flat projection (fine at corridor scale) and spatial buckets so
    the distance test stays fast for long routes.
    """
    vertices = [p for route in routes if route for p in _thin(route, 2.0)]
    if not vertices:
        return []

    lats = [p[0] for p in vertices]
    lngs = [p[1] for p in vertices]
    lat0 = (min(lats) + max(lats)) / 2
    km_per_deg_lng = KM_PER_DEG_LNG_EQUATOR * cos(radians(lat0))

    def to_xy(p: LatLng) -> tuple[float, float]:
        return p[1] * km_per_deg_lng, p[0] * KM_PER_DEG_LAT

    xy = [to_xy(p) for p in vertices]
    min_x = min(x for x, _ in xy) - buffer_km
    max_x = max(x for x, _ in xy) + buffer_km
    min_y = min(y for _, y in xy) - buffer_km
    max_y = max(y for _, y in xy) + buffer_km

    bucket = max_distance_km
    buckets: dict[tuple[int, int], list[tuple[float, float]]] = {}
    for x, y in xy:
        buckets.setdefault((int(x // bucket), int(y // bucket)), []).append((x, y))

    def near_route(x: float, y: float) -> bool:
        bx, by = int(x // bucket), int(y // bucket)
        limit = max_distance_km**2
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for vx, vy in buckets.get((bx + dx, by + dy), ()):
                    if (vx - x) ** 2 + (vy - y) ** 2 <= limit:
                        return True
        return False

    # Start from the corridor's own area (longest route × band width), not the
    # bounding box, then widen the spacing until the grid fits the budget.
    longest_km = max(cumulative_miles(r)[-1] for r in routes if r) * KM_PER_MILE
    corridor_area = (longest_km + 2 * max_distance_km) * 2 * max_distance_km
    spacing = max(2.0, 0.8 * sqrt(corridor_area / max_points))
    while True:
        grid: list[LatLng] = []
        y = min_y + spacing / 2
        while y < max_y:
            x = min_x + spacing / 2
            while x < max_x:
                if near_route(x, y):
                    grid.append((round(y / KM_PER_DEG_LAT, 4), round(x / km_per_deg_lng, 4)))
                x += spacing
            y += spacing
        if len(grid) <= max_points:
            return grid or vertices[:max_points]
        spacing *= 1.08
