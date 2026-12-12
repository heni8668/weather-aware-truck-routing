"""Route summaries and the recommendation ranking.

Ranking (lowest wins), from the brief with one addition:
  1. No Travel miles  (our addition: a route with No Travel stretches never wins)
  2. Severe miles
  3. High miles
  4. Mileage-weighted average risk
  5. Travel time
Values are rounded before comparing so floating-point noise never decides.
"""

from dataclasses import asdict, dataclass

from .geo import stretch_miles
from .risk import RiskLevel

MILES_DECIMALS = 1
RISK_DECIMALS = 2


@dataclass
class RouteSummary:
    route_id: str
    distance_miles: float
    duration_s: int
    miles_by_level: dict[str, float]
    avg_risk: float
    worst_level: RiskLevel

    def to_dict(self) -> dict:
        data = asdict(self)
        data["worst_level"] = int(self.worst_level)
        return data


@dataclass
class Recommendation:
    route_id: str
    ranking: list[str]
    reason: str
    safe: bool

    def to_dict(self) -> dict:
        return asdict(self)


def summarize(
    route_id: str,
    levels: list[RiskLevel],
    positions: list[float],
    distance_miles: float,
    duration_s: int,
) -> RouteSummary:
    stretches = stretch_miles(positions)
    miles_by_level = {level.label: 0.0 for level in RiskLevel}
    weighted = 0.0
    for level, miles in zip(levels, stretches):
        miles_by_level[level.label] += miles
        weighted += int(level) * miles
    covered = sum(stretches)
    return RouteSummary(
        route_id=route_id,
        distance_miles=round(distance_miles, MILES_DECIMALS),
        duration_s=int(duration_s),
        miles_by_level={k: round(v, MILES_DECIMALS) for k, v in miles_by_level.items()},
        avg_risk=round(weighted / covered, RISK_DECIMALS) if covered else 0.0,
        worst_level=max(levels, default=RiskLevel.LOW),
    )


def rank_key(s: RouteSummary) -> tuple:
    m = s.miles_by_level
    return (
        round(m["no_travel"], MILES_DECIMALS),
        round(m["severe"], MILES_DECIMALS),
        round(m["high"], MILES_DECIMALS),
        round(s.avg_risk, RISK_DECIMALS),
        s.duration_s,
    )


def format_duration(seconds: float) -> str:
    minutes = round(seconds / 60)
    hours, minutes = divmod(minutes, 60)
    if hours and minutes:
        return f"{hours} h {minutes:02d} min"
    return f"{hours} h" if hours else f"{minutes} min"


def _deciding_reason(winner: RouteSummary, runner_up: RouteSummary, labels: dict[str, str]) -> str:
    name, other = labels[winner.route_id], labels[runner_up.route_id]
    w, r = rank_key(winner), rank_key(runner_up)
    if w[0] != r[0]:
        return f"{name} has the fewest no-travel miles ({w[0]:g} mi vs {r[0]:g} mi on {other})"
    if w[1] != r[1]:
        return f"{name} has the fewest severe-risk miles ({w[1]:g} mi vs {r[1]:g} mi on {other})"
    if w[2] != r[2]:
        return (
            f"{name} ties on severe miles but has fewer high-risk miles "
            f"({w[2]:g} mi vs {r[2]:g} mi on {other})"
        )
    if w[3] != r[3]:
        return f"{name} has the lowest average risk ({w[3]:.2f} vs {r[3]:.2f} on {other})"
    if w[4] != r[4]:
        return (
            f"Weather risk is equal; {name} is faster "
            f"({format_duration(w[4])} vs {format_duration(r[4])} on {other})"
        )
    return f"{name} and {other} are equivalent on weather risk and travel time"


def recommend(summaries: list[RouteSummary], labels: dict[str, str]) -> Recommendation:
    ranked = sorted(summaries, key=rank_key)
    winner = ranked[0]
    name = labels[winner.route_id]

    if len(ranked) == 1:
        reason = f"{name} is the only route available"
    else:
        reason = _deciding_reason(winner, ranked[1], labels)
        fastest = min(summaries, key=lambda s: s.duration_s)
        extra = winner.duration_s - fastest.duration_s
        if fastest.route_id != winner.route_id and extra > 0:
            reason += (
                f"; {format_duration(extra)} longer than the fastest route"
                f" ({labels[fastest.route_id]})"
            )

    safe = any(s.miles_by_level["no_travel"] == 0 for s in summaries)
    return Recommendation(
        route_id=winner.route_id,
        ranking=[s.route_id for s in ranked],
        reason=reason + ".",
        safe=safe,
    )
