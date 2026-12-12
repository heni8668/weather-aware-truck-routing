import pytest

from routing.services.risk import (
    Conditions,
    RiskLevel,
    assess,
    classify_rain,
    classify_snow,
    classify_wind,
    risk_intensity,
)

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)


def weather(wind=0.0, rain=0.0, snow=0.0, gust=None):
    return Conditions(
        wind_mph=wind,
        gust_mph=wind if gust is None else gust,
        rain_in_hr=rain,
        snow_in_hr=snow,
        temp_f=40.0,
        weather_code=0,
    )


@pytest.mark.parametrize(
    "mph, level",
    [(0, L), (24.9, L), (25, M), (34.9, M), (35, H), (44.9, H), (45, S), (54.9, S), (55, N), (80, N)],
)
def test_classify_wind(mph, level):
    assert classify_wind(mph) == level


@pytest.mark.parametrize(
    "rate, level",
    [(0, L), (0.09, L), (0.10, M), (0.24, M), (0.25, H), (0.49, H), (0.50, S), (1.00, S), (1.01, N)],
)
def test_classify_rain(rate, level):
    assert classify_rain(rate) == level


@pytest.mark.parametrize(
    "rate, level",
    [(0, L), (0.4, L), (0.5, M), (0.9, M), (1.0, H), (1.9, H), (2.0, S), (3.0, S), (3.1, N)],
)
def test_classify_snow(rate, level):
    assert classify_snow(rate) == level


@pytest.mark.parametrize(
    "wind, load, level",
    [
        (50, 30_000, S),  # 45–54 mph needs MORE than 30,000 lb for No Travel
        (50, 30_001, N),
        (45, 30_001, N),
        (54.9, 30_001, N),
        (40, 40_000, H),  # 35–44 mph needs MORE than 40,000 lb for Severe
        (40, 40_001, S),
        (35, 40_001, S),
        (44.9, 40_001, S),
        (60, 1_000, N),  # ≥55 mph is No Travel for any load
        (30, 80_000, M),  # load rules do not touch lighter wind
    ],
)
def test_load_rules(wind, load, level):
    assert assess(weather(wind=wind), load).level == level


def test_load_rule_explains_itself():
    result = assess(weather(wind=38), 45_000)
    assert result.level == S
    assert any(d.startswith("Load rule") for d in result.drivers)


def test_worst_condition_wins_and_is_named():
    result = assess(weather(wind=10, rain=0.3), 20_000)
    assert result.level == H
    assert any(d.startswith("Rain") for d in result.drivers)


def test_snow_can_drive_no_travel():
    assert assess(weather(snow=3.5), 10_000).level == N


def test_calm_weather_is_low_with_no_drivers():
    result = assess(weather(), 40_000)
    assert result.level == L
    assert result.drivers == []


def test_gusts_do_not_change_the_level():
    # Our call (spec §3.3): classification uses sustained wind; gusts are informational.
    assert assess(weather(wind=20, gust=50), 40_000).level == L


def test_risk_level_labels():
    assert [lvl.label for lvl in RiskLevel] == ["low", "moderate", "high", "severe", "no_travel"]


def test_risk_intensity_calm_is_zero():
    assert risk_intensity(weather(), 40_000) == 0


def test_risk_intensity_interpolates_inside_band():
    # Wind 30 is halfway through Moderate (25–35) → 1.5
    assert risk_intensity(weather(wind=30), 10_000) == pytest.approx(1.5, abs=0.01)


def test_risk_intensity_respects_load_rules():
    assert risk_intensity(weather(wind=40), 45_000) >= 3.0


def test_risk_intensity_is_capped_at_four():
    assert risk_intensity(weather(wind=120, rain=5, snow=10), 80_000) == 4.0
