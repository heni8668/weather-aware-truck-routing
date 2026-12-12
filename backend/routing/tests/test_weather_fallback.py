from datetime import datetime, timezone

import pytest

from routing.services import clients
from routing.services.errors import UpstreamError
from routing.services.weather_fallback import FallbackWeatherClient

T0 = datetime(2026, 12, 13, 8, 0, tzinfo=timezone.utc)


class Stub:
    def __init__(self, result=None, error=None):
        self.result, self.error, self.calls = result, error, 0

    def hourly(self, points, start, end):
        self.calls += 1
        if self.error:
            raise UpstreamError(self.error)
        return self.result


def test_uses_the_primary_source_when_it_works():
    primary, fallback = Stub(result=["open-meteo"]), Stub(result=["met"])

    assert FallbackWeatherClient(primary, fallback).hourly([], T0, T0) == ["open-meteo"]
    assert fallback.calls == 0


def test_switches_to_the_fallback_when_the_primary_fails():
    primary = Stub(error="The weather service is busy (rate limit).")
    fallback = Stub(result=["met"])

    assert FallbackWeatherClient(primary, fallback).hourly([], T0, T0) == ["met"]


def test_both_sources_failing_gives_one_readable_error():
    client = FallbackWeatherClient(Stub(error="busy"), Stub(error="down"))

    with pytest.raises(UpstreamError, match="Weather data is unavailable"):
        client.hourly([], T0, T0)


def test_production_client_has_a_fallback():
    assert isinstance(clients.get_weather_client(), FallbackWeatherClient)
