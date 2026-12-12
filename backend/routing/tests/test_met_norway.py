from datetime import datetime, timedelta, timezone

import pytest

from routing.services.errors import UpstreamError
from routing.services.met_norway import MetNorwayClient
from routing.services.weather import conditions_at

from .fakes import FakeResponse, FakeSession

T0 = datetime(2026, 12, 13, 8, 0, tzinfo=timezone.utc)


def met_payload(entries):
    """entries: (hour offset, wind m/s, temp °C, next_1h mm or None, next_6h mm or None, gust m/s or None)."""
    series = []
    for offset, wind, temp, p1, p6, gust in entries:
        instant = {"wind_speed": wind, "air_temperature": temp}
        if gust is not None:
            instant["wind_speed_of_gust"] = gust
        data = {"instant": {"details": instant}}
        if p1 is not None:
            data["next_1_hours"] = {"details": {"precipitation_amount": p1}}
        if p6 is not None:
            data["next_6_hours"] = {"details": {"precipitation_amount": p6}}
        series.append({"time": (T0 + timedelta(hours=offset)).strftime("%Y-%m-%dT%H:%M:%SZ"), "data": data})
    return {"properties": {"meta": {"units": {"wind_speed": "m/s"}}, "timeseries": series}}


CALM = met_payload([(0, 2.0, 5.0, 0.0, 0.0, None), (1, 2.0, 5.0, 0.0, 0.0, None), (2, 2.0, 5.0, None, 0.0, None)])


def client_with(responder):
    session = FakeSession(responder)
    return MetNorwayClient(session=session, user_agent="test-agent/1.0"), session


def test_converts_units_and_falls_back_to_wind_for_missing_gusts():
    payload = met_payload([(0, 10.0, 0.0, 0.0, None, None), (1, 20.0, 10.0, 0.0, None, 30.0)])
    client, _ = client_with(lambda *a: FakeResponse(200, payload))

    (series,) = client.hourly([(41.14, -104.82)], T0, T0 + timedelta(hours=1))

    assert series.wind_mph[0] == pytest.approx(22.369, abs=0.01)  # 10 m/s
    assert series.gust_mph[0] == series.wind_mph[0]  # no gust data → sustained wind
    assert series.gust_mph[1] == pytest.approx(67.108, abs=0.01)  # 30 m/s
    assert series.temp_f == [pytest.approx(32.0), pytest.approx(50.0)]


def test_precipitation_belongs_to_the_period_it_ends_and_six_hour_totals_become_hourly_rates():
    # 2.54 mm in the hour after T0; 15.24 mm over the 6 hours after T0+1h.
    payload = met_payload([(0, 1.0, 5.0, 2.54, None, None), (1, 1.0, 5.0, None, 15.24, None), (7, 1.0, 5.0, None, 0.0, None)])
    client, _ = client_with(lambda *a: FakeResponse(200, payload))

    (series,) = client.hourly([(41.14, -104.82)], T0, T0 + timedelta(hours=7))

    assert series.rain_in[1] == pytest.approx(0.10)  # hour T0→T0+1h, reported at its end
    assert series.rain_in[2] == pytest.approx(0.10)  # 0.60 in over 6 h → 0.10 in/hr
    # Conditions 3 h into the 6-hour block read its hourly rate.
    assert conditions_at(series, T0 + timedelta(hours=4)).rain_in_hr == pytest.approx(0.10)


def test_precipitation_at_or_below_freezing_is_snow_at_ten_to_one():
    payload = met_payload([(0, 1.0, -2.0, 2.54, None, None), (1, 1.0, -2.0, 0.0, None, None)])
    client, _ = client_with(lambda *a: FakeResponse(200, payload))

    (series,) = client.hourly([(41.14, -104.82)], T0, T0 + timedelta(hours=1))

    assert series.rain_in[1] == 0.0
    assert series.snow_in[1] == pytest.approx(1.0)  # 0.10 in of water → 1.0 in of snow


def test_identifies_itself_and_shares_one_request_per_forecast_cell():
    client, session = client_with(lambda *a: FakeResponse(200, CALM))

    series = client.hourly([(41.14, -104.82), (41.15, -104.83), (35.0, -100.0)], T0, T0 + timedelta(hours=2))

    assert len(series) == 3
    assert len(session.calls) == 2  # first two points share a 0.2° cell
    headers = session.calls[0][2]["headers"]
    assert headers["User-Agent"] == "test-agent/1.0"
    assert set(session.calls[0][2]["params"]) == {"lat", "lon"}


def test_repeat_requests_are_served_from_cache():
    client, session = client_with(lambda *a: FakeResponse(200, CALM))

    client.hourly([(41.14, -104.82)], T0, T0 + timedelta(hours=2))
    client.hourly([(41.14, -104.82)], T0, T0 + timedelta(hours=2))

    assert len(session.calls) == 1


def test_failure_raises_upstream_error():
    client, _ = client_with(lambda *a: FakeResponse(429, {}))

    with pytest.raises(UpstreamError):
        client.hourly([(41.14, -104.82)], T0, T0 + timedelta(hours=2))
