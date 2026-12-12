"""Weather risk rules from the assessment brief.

Every value maps to exactly one level. Where the brief's bands share an edge
(e.g. rain 0.25 is listed in both Moderate and High) the edge belongs to the
higher band, except the top edges, where the brief says "> 1.00" / "> 3.0".
"""

from dataclasses import dataclass, field
from enum import IntEnum


class RiskLevel(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return self.name.lower()

    @property
    def title(self) -> str:
        return self.name.replace("_", " ").title()


# (level, lower bound, bound is inclusive) — read as "value at/above bound → level".
Band = tuple[RiskLevel, float, bool]

WIND_BANDS_MPH: list[Band] = [
    (RiskLevel.MODERATE, 25, True),
    (RiskLevel.HIGH, 35, True),
    (RiskLevel.SEVERE, 45, True),
    (RiskLevel.NO_TRAVEL, 55, True),
]
RAIN_BANDS_IN_HR: list[Band] = [
    (RiskLevel.MODERATE, 0.10, True),
    (RiskLevel.HIGH, 0.25, True),
    (RiskLevel.SEVERE, 0.50, True),
    (RiskLevel.NO_TRAVEL, 1.00, False),
]
SNOW_BANDS_IN_HR: list[Band] = [
    (RiskLevel.MODERATE, 0.5, True),
    (RiskLevel.HIGH, 1.0, True),
    (RiskLevel.SEVERE, 2.0, True),
    (RiskLevel.NO_TRAVEL, 3.0, False),
]

# Load rules (brief): heavier trucks are more exposed to strong crosswinds.
NO_TRAVEL_WIND_MPH = 55
HEAVY_WIND_RANGE_MPH = (45, 55)
HEAVY_LOAD_LB = 30_000  # more than this in 45–54 mph wind → No Travel
STRONG_WIND_RANGE_MPH = (35, 45)
STRONG_LOAD_LB = 40_000  # more than this in 35–44 mph wind → Severe


@dataclass(frozen=True)
class Conditions:
    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float
    temp_f: float
    weather_code: int


@dataclass(frozen=True)
class RiskAssessment:
    level: RiskLevel
    drivers: list[str] = field(default_factory=list)


def _classify(value: float, bands: list[Band]) -> RiskLevel:
    level = RiskLevel.LOW
    for band_level, bound, inclusive in bands:
        if value > bound or (inclusive and value == bound):
            level = band_level
    return level


def classify_wind(mph: float) -> RiskLevel:
    return _classify(mph, WIND_BANDS_MPH)


def classify_rain(in_hr: float) -> RiskLevel:
    return _classify(in_hr, RAIN_BANDS_IN_HR)


def classify_snow(in_hr: float) -> RiskLevel:
    return _classify(in_hr, SNOW_BANDS_IN_HR)


def _load_rule(wind_mph: float, load_lb: float) -> RiskLevel | None:
    """Level forced by the load rules, or None when no rule applies."""
    if wind_mph >= NO_TRAVEL_WIND_MPH:
        return RiskLevel.NO_TRAVEL
    low, high = HEAVY_WIND_RANGE_MPH
    if low <= wind_mph < high and load_lb > HEAVY_LOAD_LB:
        return RiskLevel.NO_TRAVEL
    low, high = STRONG_WIND_RANGE_MPH
    if low <= wind_mph < high and load_lb > STRONG_LOAD_LB:
        return RiskLevel.SEVERE
    return None


def assess(conditions: Conditions, load_lb: float) -> RiskAssessment:
    """Checkpoint risk: worst of wind/rain/snow, then raised by the load rules."""
    readings = [
        (classify_wind(conditions.wind_mph), f"Wind {conditions.wind_mph:.0f} mph"),
        (classify_rain(conditions.rain_in_hr), f"Rain {conditions.rain_in_hr:.2f} in/hr"),
        (classify_snow(conditions.snow_in_hr), f"Snow {conditions.snow_in_hr:.1f} in/hr"),
    ]
    level = max(lvl for lvl, _ in readings)
    drivers = [f"{text} ({lvl.title})" for lvl, text in readings if lvl > RiskLevel.LOW]

    forced = _load_rule(conditions.wind_mph, load_lb)
    if forced is not None and forced > level:
        level = forced
        drivers.append(
            f"Load rule: {conditions.wind_mph:.0f} mph wind with {load_lb:,.0f} lb → {forced.title}"
        )
    return RiskAssessment(level=level, drivers=drivers)


def _position(value: float, bands: list[Band]) -> float:
    """Continuous 0–4 position of a value within its band (for smooth heatmaps)."""
    bounds = [0.0] + [bound for _, bound, _ in bands]
    level = int(_classify(value, bands))
    if level >= RiskLevel.NO_TRAVEL:
        return float(RiskLevel.NO_TRAVEL)
    lower, upper = bounds[level], bounds[level + 1]
    return level + min(1.0, max(0.0, (value - lower) / (upper - lower)))


def risk_intensity(conditions: Conditions, load_lb: float) -> float:
    intensity = max(
        _position(conditions.wind_mph, WIND_BANDS_MPH),
        _position(conditions.rain_in_hr, RAIN_BANDS_IN_HR),
        _position(conditions.snow_in_hr, SNOW_BANDS_IN_HR),
    )
    forced = _load_rule(conditions.wind_mph, load_lb)
    if forced is not None:
        intensity = max(intensity, float(forced))
    return min(intensity, float(RiskLevel.NO_TRAVEL))
