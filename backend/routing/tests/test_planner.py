from datetime import datetime, timedelta, timezone

import pytest

from routing.services.geo import KM_PER_MILE
from routing.services.google_routes import Route, RoutesClient, Step
from routing.services.planner import INTERVALS, eta_at_mile, plan_trip
from routing.services.weather import WeatherClient

from .fakes import FakeResponse, FakeSession, google_route_json, open_meteo_responder, straight_line

METERS_PER_MILE = KM_PER_MILE * 1000
MILES_PER_DEG_LAT = 69.09
DEPARTURE = (datetime.now(timezone.utc) + timedelta(days=1)).replace(minute=0, second=0, microsecond=0)


def north_route(lng, miles, duration_s, n=80):
    start = (35.0, lng)
    end = (35.0 + miles / MILES_PER_DEG_LAT, lng)
    return google_route_json(straight_line(start, end, n), duration_s, miles * METERS_PER_MILE)


def routes_client(*raw_routes):
    session = FakeSession(lambda *a: FakeResponse(200, {"routes": list(raw_routes)}))
    return RoutesClient("test-key", session=session)


class SpyWeatherClient(WeatherClient):
    def __init__(self, values=None):
        super().__init__(session=FakeSession(open_meteo_responder(values)))
        self.windows = []

    def hourly(self, points, start, end):
        self.windows.append((len(points), start, end))
        return super().hourly(points, start, end)


def windy_on(lng, wind):
    return lambda lat, lon, h, t: {"wind": wind} if abs(lon - lng) < 0.1 else {}


def test_result_contains_every_interval_and_checkpoint_positions():
    result = plan_trip(
        (35.0, -100.0),
        (35.9, -100.0),
        DEPARTURE,
        30_000,
        routes_client(north_route(-100.0, 60, 3600), north_route(-100.6, 70, 4200)),
        SpyWeatherClient(),
    )

    assert set(result["intervals"]) == {str(i) for i in INTERVALS}
    a = result["intervals"]["25"]["checkpoints"]["A"]
    assert [c["mile"] for c in a] == pytest.approx([0, 25, 50, 60], abs=0.1)
    assert sum(c["stretch_miles"] for c in a) == pytest.approx(60, abs=0.1)
    assert [r["id"] for r in result["routes"]] == ["A", "B"]
    assert result["routes"][0]["polyline"]


def test_checkpoint_carries_eta_weather_and_level():
    result = plan_trip(
        (35.0, -100.0), (35.9, -100.0), DEPARTURE, 30_000,
        routes_client(north_route(-100.0, 60, 3600)), SpyWeatherClient(),
    )

    first, last = result["intervals"]["10"]["checkpoints"]["A"][0], result["intervals"]["10"]["checkpoints"]["A"][-1]
    assert datetime.fromisoformat(first["eta"]) == DEPARTURE
    assert datetime.fromisoformat(last["eta"]) == DEPARTURE + timedelta(seconds=3600)
    assert first["level"] == 0 and first["level_label"] == "low"
    assert {"wind_mph", "gust_mph", "rain_in_hr", "snow_in_hr", "temp_f", "weather_code", "drivers", "lat", "lng"} <= set(first)


def test_eta_follows_step_durations_not_average_speed():
    route = Route(
        id="A", label="Route A", description="", encoded_polyline="", points=[(35.0, -100.0), (35.3, -100.0)],
        distance_m=20 * METERS_PER_MILE, duration_s=1800,
        steps=[Step(10 * METERS_PER_MILE, 600), Step(10 * METERS_PER_MILE, 1200)],
    )

    assert eta_at_mile(route, 15, DEPARTURE) == DEPARTURE + timedelta(seconds=1200)
    assert eta_at_mile(route, 0, DEPARTURE) == DEPARTURE
    assert eta_at_mile(route, 20, DEPARTURE) == DEPARTURE + timedelta(seconds=1800)


def test_windy_route_is_not_recommended_for_a_heavy_load():
    result = plan_trip(
        (35.0, -100.0), (35.9, -100.0), DEPARTURE, 35_000,
        routes_client(north_route(-100.0, 60, 3600), north_route(-100.6, 70, 4200)),
        SpyWeatherClient(windy_on(-100.0, 50)),
    )

    interval = result["intervals"]["25"]
    assert interval["summaries"]["A"]["miles_by_level"]["no_travel"] > 0
    assert interval["recommendation"]["route_id"] == "B"
    assert interval["recommendation"]["safe"] is True


def test_short_trip_has_only_start_and_end_checkpoints():
    result = plan_trip(
        (35.0, -100.0), (35.1, -100.0), DEPARTURE, 20_000,
        routes_client(north_route(-100.0, 7, 600)), SpyWeatherClient(),
    )

    for interval in INTERVALS:
        checkpoints = result["intervals"][str(interval)]["checkpoints"]["A"]
        assert [c["mile"] for c in checkpoints] == pytest.approx([0, 7], abs=0.1)
        assert sum(c["stretch_miles"] for c in checkpoints) == pytest.approx(7, abs=0.1)


def test_weather_is_fetched_once_for_the_whole_trip_window():
    weather = SpyWeatherClient()

    plan_trip(
        (35.0, -100.0), (35.9, -100.0), DEPARTURE, 30_000,
        routes_client(north_route(-100.0, 60, 3600), north_route(-100.6, 70, 4200)),
        weather,
    )

    assert len(weather.windows) == 1
    _, start, end = weather.windows[0]
    assert start <= DEPARTURE
    assert end >= DEPARTURE + timedelta(seconds=4200)


def test_weather_window_matches_the_heatmap_window_so_cache_is_shared():
    weather = SpyWeatherClient()

    plan_trip(
        (35.0, -100.0), (35.9, -100.0), DEPARTURE, 30_000,
        routes_client(north_route(-100.0, 60, 3600)), weather,
    )

    _, start, end = weather.windows[0]
    assert start == DEPARTURE
    assert end == DEPARTURE + timedelta(hours=48)


def test_weather_window_is_hour_aligned_for_off_hour_departures():
    weather = SpyWeatherClient()

    plan_trip(
        (35.0, -100.0), (35.9, -100.0), DEPARTURE + timedelta(minutes=30), 30_000,
        routes_client(north_route(-100.0, 60, 3600)), weather,
    )

    _, start, end = weather.windows[0]
    assert start == DEPARTURE
    assert end == DEPARTURE + timedelta(hours=48)
