from datetime import datetime, timedelta

import pytest

from routing.services.heatmap import FORECAST_HOURS, build_heatmap

from .fakes import encode_polyline, straight_line
from .test_planner import DEPARTURE, SpyWeatherClient, windy_on

POLY_A = encode_polyline(straight_line((35.0, -100.0), (35.9, -100.0)))
POLY_B = encode_polyline(straight_line((35.0, -100.6), (35.9, -100.6)))


def test_heatmap_has_49_hourly_frames_from_departure_hour():
    departure = DEPARTURE + timedelta(minutes=40)

    heatmap = build_heatmap([POLY_A, POLY_B], departure, 30_000, SpyWeatherClient())

    times = [datetime.fromisoformat(t) for t in heatmap["times"]]
    assert FORECAST_HOURS == 48
    assert len(times) == 49
    assert times[0] == DEPARTURE  # floored to the hour
    assert times[-1] - times[0] == timedelta(hours=48)


def test_every_frame_has_one_value_per_point_within_budget():
    heatmap = build_heatmap([POLY_A, POLY_B], DEPARTURE, 30_000, SpyWeatherClient())

    n = len(heatmap["points"])
    assert 0 < n <= 150
    assert len(heatmap["values"]) == 49
    assert all(len(frame) == n for frame in heatmap["values"])


def test_windy_cells_show_high_intensity_for_heavy_loads():
    heatmap = build_heatmap([POLY_A], DEPARTURE, 35_000, SpyWeatherClient(windy_on(-100.0, 50)))

    windy_columns = [i for i, (_, lng) in enumerate(heatmap["points"]) if abs(lng - (-100.0)) < 0.05]
    calm_columns = [i for i, (_, lng) in enumerate(heatmap["points"]) if abs(lng - (-100.0)) > 0.15]  # snaps to another 0.2° cell
    assert windy_columns and calm_columns
    assert all(heatmap["values"][0][i] >= 3 for i in windy_columns)
    assert all(heatmap["values"][0][i] < 1 for i in calm_columns)


def test_weather_is_requested_once_for_the_48h_window():
    weather = SpyWeatherClient()

    build_heatmap([POLY_A], DEPARTURE, 30_000, weather)

    assert len(weather.windows) == 1
    _, start, end = weather.windows[0]
    assert start == DEPARTURE
    assert end == DEPARTURE + timedelta(hours=48)


def test_short_trip_still_has_points():
    tiny = encode_polyline(straight_line((35.0, -100.0), (35.05, -100.0), n=5))

    heatmap = build_heatmap([tiny], DEPARTURE, 30_000, SpyWeatherClient())

    assert len(heatmap["points"]) >= 1


def test_values_are_rounded_and_in_range():
    heatmap = build_heatmap([POLY_A], DEPARTURE, 30_000, SpyWeatherClient(windy_on(-100.0, 30)))

    flat = [v for frame in heatmap["values"] for v in frame]
    assert all(0 <= v <= 4 for v in flat)
    assert all(v == pytest.approx(round(v, 2)) for v in flat)
