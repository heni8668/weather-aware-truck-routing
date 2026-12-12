from datetime import datetime, timezone

import pytest
import requests

from routing.services.errors import UpstreamError
from routing.services.weather import HourlySeries, WeatherClient, conditions_at

from .fakes import FakeResponse, FakeSession, open_meteo_responder

START = datetime(2026, 12, 13, 8, 0, tzinfo=timezone.utc)
END = datetime(2026, 12, 13, 14, 0, tzinfo=timezone.utc)


def client_with(responder, **kwargs):
    session = FakeSession(responder)
    return WeatherClient(session=session, **kwargs), session


def test_points_in_the_same_cell_share_one_request_and_keep_order():
    client, session = client_with(open_meteo_responder(lambda lat, lng, h, t: {"wind": 30.0 if lat > 40 else 5.0}))
    points = [(35.001, -100.001), (41.0, -100.0), (35.002, -100.002)]

    series = client.hourly(points, START, END)

    assert len(session.calls) == 1
    assert session.calls[0][2]["params"]["latitude"].count(",") == 1  # 2 unique cells
    assert len(series) == 3
    assert series[0].wind_mph[0] == 5.0
    assert series[1].wind_mph[0] == 30.0
    assert series[2] is series[0] or series[2].wind_mph == series[0].wind_mph


def test_requests_imperial_units_and_hour_window():
    client, session = client_with(open_meteo_responder())

    client.hourly([(35.0, -100.0)], START, END)

    params = session.calls[0][2]["params"]
    assert params["wind_speed_unit"] == "mph"
    assert params["precipitation_unit"] == "inch"
    assert params["timezone"] == "GMT"
    assert params["start_hour"] == "2026-12-13T08:00"
    assert params["end_hour"] == "2026-12-13T14:00"


def test_many_points_are_batched():
    client, session = client_with(open_meteo_responder(), batch_size=100)
    points = [(30.0 + i * 0.3, -100.0) for i in range(150)]

    series = client.hourly(points, START, END)

    assert len(session.calls) == 2
    assert len(series) == 150


def test_rain_includes_showers():
    client, _ = client_with(open_meteo_responder(lambda *a: {"rain": 0.1, "showers": 0.05}))

    series = client.hourly([(35.0, -100.0)], START, END)[0]

    assert series.rain_in[0] == pytest.approx(0.15)


def test_snowfall_in_centimetres_is_converted_to_inches():
    client, _ = client_with(open_meteo_responder(lambda *a: {"snow": 2.54}, snow_unit="cm"))

    series = client.hourly([(35.0, -100.0)], START, END)[0]

    assert series.snow_in[0] == pytest.approx(1.0)


def test_upstream_failure_raises_upstream_error():
    client, _ = client_with(lambda *a: FakeResponse(500, {"reason": "boom"}))

    with pytest.raises(UpstreamError):
        client.hourly([(35.0, -100.0)], START, END)


def test_repeat_request_is_served_from_cache():
    client, session = client_with(open_meteo_responder())

    client.hourly([(35.0, -100.0)], START, END)
    client.hourly([(35.0, -100.0)], START, END)

    assert len(session.calls) == 1


def _series():
    times = [datetime(2026, 12, 13, h, 0, tzinfo=timezone.utc) for h in (9, 10, 11, 12)]
    return HourlySeries(
        times=times,
        wind_mph=[10.0, 20.0, 30.0, 40.0],
        gust_mph=[15.0, 25.0, 35.0, 45.0],
        rain_in=[0.0, 0.05, 0.30, 0.0],
        snow_in=[0.0, 0.0, 0.6, 0.0],
        temp_f=[30.0, 32.0, 34.0, 36.0],
        weather_code=[0, 61, 63, 0],
    )


def test_conditions_between_hours_interpolate_wind_and_use_the_hour_ending_bucket():
    c = conditions_at(_series(), datetime(2026, 12, 13, 10, 30, tzinfo=timezone.utc))

    assert c.wind_mph == pytest.approx(25.0)
    assert c.gust_mph == pytest.approx(30.0)
    assert c.rain_in_hr == pytest.approx(0.30)  # 11:00 value covers 10:00–11:00
    assert c.snow_in_hr == pytest.approx(0.6)
    assert c.weather_code == 63


def test_conditions_exactly_on_the_hour_use_that_hour():
    c = conditions_at(_series(), datetime(2026, 12, 13, 10, 0, tzinfo=timezone.utc))

    assert c.wind_mph == 20.0
    assert c.rain_in_hr == 0.05


def test_conditions_outside_the_window_clamp_to_the_ends():
    before = conditions_at(_series(), datetime(2026, 12, 13, 7, 0, tzinfo=timezone.utc))
    after = conditions_at(_series(), datetime(2026, 12, 13, 20, 0, tzinfo=timezone.utc))

    assert before.wind_mph == 10.0
    assert after.wind_mph == 40.0


def test_nearby_points_share_a_forecast_cell():
    client, session = client_with(open_meteo_responder())

    # ~5 miles apart: same 0.2° forecast cell → one location requested.
    client.hourly([(35.00, -100.00), (35.07, -100.02)], START, END)

    assert "," not in session.calls[0][2]["params"]["latitude"]


def test_rate_limit_is_retried_once(monkeypatch):
    monkeypatch.setattr("routing.services.weather.RETRY_DELAY_S", 0)
    responses = [FakeResponse(429, {"reason": "Minutely API request limit exceeded"})]
    ok = open_meteo_responder()

    def respond(method, url, kwargs):
        return responses.pop(0) if responses else ok(method, url, kwargs)

    client, session = client_with(respond)

    series = client.hourly([(35.0, -100.0)], START, END)

    assert len(series) == 1
    assert len(session.calls) == 2


def test_network_error_is_retried_once(monkeypatch):
    monkeypatch.setattr("routing.services.weather.RETRY_DELAY_S", 0)
    failures = [requests.ConnectTimeout("handshake timed out")]
    ok = open_meteo_responder()

    def respond(method, url, kwargs):
        if failures:
            raise failures.pop(0)
        return ok(method, url, kwargs)

    client, session = client_with(respond)

    series = client.hourly([(35.0, -100.0)], START, END)

    assert len(series) == 1
    assert len(session.calls) == 2


def test_persistent_network_error_says_unreachable(monkeypatch):
    monkeypatch.setattr("routing.services.weather.RETRY_DELAY_S", 0)

    def respond(method, url, kwargs):
        raise requests.ConnectionError("down")

    client, session = client_with(respond)

    with pytest.raises(UpstreamError, match="unreachable"):
        client.hourly([(35.0, -100.0)], START, END)
    assert len(session.calls) == 2


def test_persistent_rate_limit_gives_a_friendly_message(monkeypatch):
    monkeypatch.setattr("routing.services.weather.RETRY_DELAY_S", 0)
    client, _ = client_with(lambda *a: FakeResponse(429, {"reason": "limit"}))

    with pytest.raises(UpstreamError, match="busy"):
        client.hourly([(35.0, -100.0)], START, END)


def test_too_many_distinct_cells_are_coarsened_to_the_location_budget():
    from routing.services.weather import MAX_LOCATIONS

    client, session = client_with(open_meteo_responder(), batch_size=100)
    # 800 points on a 0.25° lattice → 800 distinct 0.2° cells, far over budget.
    points = [(25.0 + (i // 40) * 0.25, -120.0 + (i % 40) * 0.25) for i in range(800)]

    series = client.hourly(points, START, END)

    requested = sum(call[2]["params"]["latitude"].count(",") + 1 for call in session.calls)
    assert requested <= MAX_LOCATIONS
    assert len(series) == 800
