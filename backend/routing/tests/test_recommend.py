import pytest

from routing.services.recommend import RouteSummary, recommend, summarize
from routing.services.risk import RiskLevel

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)
LABELS = {"A": "Route A", "B": "Route B", "C": "Route C"}


def make(route_id, *, no_travel=0.0, severe=0.0, high=0.0, avg=0.0, duration=36_000):
    return RouteSummary(
        route_id=route_id,
        distance_miles=600.0,
        duration_s=duration,
        miles_by_level={
            "low": 600.0 - no_travel - severe - high,
            "moderate": 0.0,
            "high": high,
            "severe": severe,
            "no_travel": no_travel,
        },
        avg_risk=avg,
        worst_level=N if no_travel else S if severe else H if high else L,
    )


def test_summarize_counts_stretch_miles_per_level():
    summary = summarize("A", [L, H, L, L], [0, 25, 50, 60], 60.0, 3600)

    assert summary.miles_by_level["high"] == pytest.approx(25)
    assert summary.miles_by_level["low"] == pytest.approx(35)
    assert summary.miles_by_level["severe"] == 0
    assert set(summary.miles_by_level) == {"low", "moderate", "high", "severe", "no_travel"}
    assert summary.avg_risk == round(2 * 25 / 60, 2)
    assert summary.worst_level == H


def test_summary_to_dict_uses_plain_types():
    d = summarize("A", [L, S], [0, 10], 10.0, 600).to_dict()
    assert d["worst_level"] == 3
    assert isinstance(d["worst_level"], int)


def test_no_travel_miles_rank_first():
    rec = recommend([make("A", no_travel=5), make("B", severe=200)], LABELS)
    assert rec.route_id == "B"


def test_fewest_severe_miles_wins():
    rec = recommend([make("A", severe=40), make("B", severe=10, high=300)], LABELS)
    assert rec.route_id == "B"
    assert "severe" in rec.reason


def test_tie_on_severe_falls_to_high_miles():
    rec = recommend([make("A", severe=10, high=50), make("B", severe=10, high=20)], LABELS)
    assert rec.route_id == "B"
    assert "high" in rec.reason


def test_tie_on_severe_and_high_falls_to_average_risk():
    rec = recommend([make("A", avg=1.2), make("B", avg=0.4)], LABELS)
    assert rec.route_id == "B"
    assert "average risk" in rec.reason


def test_full_tie_falls_to_shortest_travel_time():
    rec = recommend([make("A", duration=40_000), make("B", duration=36_000)], LABELS)
    assert rec.route_id == "B"
    assert "faster" in rec.reason


def test_tiny_differences_are_treated_as_ties():
    # 10.04 vs 10.01 severe miles both round to 10.0 → decided by duration instead.
    rec = recommend(
        [make("A", severe=10.01, duration=40_000), make("B", severe=10.04, duration=36_000)],
        LABELS,
    )
    assert rec.route_id == "B"


def test_ranking_lists_all_routes_best_first():
    rec = recommend([make("A", severe=40), make("B"), make("C", severe=5)], LABELS)
    assert rec.ranking == ["B", "C", "A"]


def test_safe_is_false_only_when_every_route_has_no_travel():
    assert recommend([make("A", no_travel=1), make("B", no_travel=3)], LABELS).safe is False
    assert recommend([make("A", no_travel=1), make("B")], LABELS).safe is True


def test_reason_mentions_extra_time_when_winner_is_slower():
    rec = recommend([make("A", severe=40, duration=36_000), make("B", duration=37_800)], LABELS)
    assert rec.route_id == "B"
    assert "Route B" in rec.reason
    assert "30 min longer" in rec.reason


def test_single_route_still_gets_a_reason():
    rec = recommend([make("A")], LABELS)
    assert rec.route_id == "A"
    assert rec.reason
