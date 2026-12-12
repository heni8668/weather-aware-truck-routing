"""Test doubles and helpers shared by the backend tests."""

from datetime import datetime, timedelta, timezone


def encode_polyline(points):
    """Google polyline encoder (test helper, inverse of geo.decode_polyline)."""
    out, prev_lat, prev_lng = [], 0, 0
    for lat, lng in points:
        ilat, ilng = round(lat * 1e5), round(lng * 1e5)
        for delta in (ilat - prev_lat, ilng - prev_lng):
            value = ~(delta << 1) if delta < 0 else delta << 1
            while value >= 0x20:
                out.append(chr((0x20 | (value & 0x1F)) + 63))
                value >>= 5
            out.append(chr(value + 63))
        prev_lat, prev_lng = ilat, ilng
    return "".join(out)


def straight_line(start, end, n=50):
    (lat1, lng1), (lat2, lng2) = start, end
    return [(lat1 + (lat2 - lat1) * i / (n - 1), lng1 + (lng2 - lng1) * i / (n - 1)) for i in range(n)]


def google_route_json(points, duration_s, distance_m, description="I-35 N", steps=None):
    steps = steps or [(distance_m / 2, duration_s / 2), (distance_m / 2, duration_s / 2)]
    return {
        "distanceMeters": distance_m,
        "duration": f"{duration_s}s",
        "description": description,
        "polyline": {"encodedPolyline": encode_polyline(points)},
        "legs": [
            {"steps": [{"distanceMeters": d, "staticDuration": f"{s}s"} for d, s in steps]}
        ],
    }


class FakeResponse:
    def __init__(self, status_code=200, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload if payload is not None else {}
        self.text = text or str(self._payload)

    def json(self):
        return self._payload


class FakeSession:
    """Records requests; `responder(method, url, kwargs)` returns a FakeResponse."""

    def __init__(self, responder):
        self.responder = responder
        self.calls = []

    def post(self, url, **kwargs):
        self.calls.append(("POST", url, kwargs))
        return self.responder("POST", url, kwargs)

    def get(self, url, **kwargs):
        self.calls.append(("GET", url, kwargs))
        return self.responder("GET", url, kwargs)


CALM = {"wind": 5.0, "gust": 8.0, "rain": 0.0, "showers": 0.0, "snow": 0.0, "temp": 45.0, "code": 0}


def open_meteo_responder(values=None, snow_unit="inch"):
    """Fake Open-Meteo forecast endpoint.

    `values(lat, lng, hour_index, time_str) -> dict` overrides CALM keys.
    """

    def respond(method, url, kwargs):
        params = kwargs["params"]
        lats = [float(v) for v in params["latitude"].split(",")]
        lngs = [float(v) for v in params["longitude"].split(",")]
        start = datetime.fromisoformat(params["start_hour"]).replace(tzinfo=timezone.utc)
        end = datetime.fromisoformat(params["end_hour"]).replace(tzinfo=timezone.utc)
        hours = int((end - start).total_seconds() // 3600) + 1
        times = [(start + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(hours)]

        entries = []
        for lat, lng in zip(lats, lngs):
            rows = [{**CALM, **(values(lat, lng, h, t) if values else {})} for h, t in enumerate(times)]
            entries.append(
                {
                    "latitude": lat,
                    "longitude": lng,
                    "hourly_units": {"snowfall": snow_unit},
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [r["wind"] for r in rows],
                        "wind_gusts_10m": [r["gust"] for r in rows],
                        "rain": [r["rain"] for r in rows],
                        "showers": [r["showers"] for r in rows],
                        "snowfall": [r["snow"] for r in rows],
                        "temperature_2m": [r["temp"] for r in rows],
                        "weather_code": [r["code"] for r in rows],
                    },
                }
            )
        return FakeResponse(200, entries if len(entries) > 1 else entries[0])

    return respond


def future(hours=24):
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).replace(microsecond=0)
