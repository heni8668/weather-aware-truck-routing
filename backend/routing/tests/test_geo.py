import pytest

from routing.services.geo import (
    checkpoint_miles,
    corridor_grid,
    cumulative_miles,
    decode_polyline,
    haversine_miles,
    point_at_mile,
    stretch_miles,
)

DALLAS = (32.7767, -96.7970)
DENVER = (39.7392, -104.9903)


def test_decode_polyline_matches_google_reference_example():
    assert decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@") == [
        (38.5, -120.2),
        (40.7, -120.95),
        (43.252, -126.453),
    ]


def test_decode_empty_polyline_is_empty():
    assert decode_polyline("") == []


def test_haversine_dallas_to_denver():
    assert haversine_miles(DALLAS, DENVER) == pytest.approx(663.0, abs=2)


def test_cumulative_miles_starts_at_zero_and_grows():
    cum = cumulative_miles([DALLAS, DENVER, DALLAS])
    assert cum[0] == 0.0
    assert cum[2] == pytest.approx(2 * cum[1])


@pytest.mark.parametrize(
    "total, interval, expected",
    [
        (60, 25, [0, 25, 50, 60]),
        (50, 25, [0, 25, 50]),
        (7, 10, [0, 7]),
        (100, 50, [0, 50, 100]),
    ],
)
def test_checkpoint_miles(total, interval, expected):
    assert checkpoint_miles(total, interval) == pytest.approx(expected)


def test_checkpoint_miles_drops_near_duplicate_final_point():
    # A route 50.02 mi long should not get a second checkpoint 0.02 mi after mile 50.
    assert checkpoint_miles(50.02, 25) == pytest.approx([0, 25, 50.02])


def test_stretch_miles_split_at_midpoints_and_sum_to_length():
    stretches = stretch_miles([0, 25, 50, 60])
    assert stretches == pytest.approx([12.5, 25, 17.5, 5])
    assert sum(stretches) == pytest.approx(60)


def test_stretch_miles_two_points():
    assert stretch_miles([0, 7]) == pytest.approx([3.5, 3.5])


def test_point_at_mile_interpolates_and_clamps():
    line = [(0.0, 0.0), (0.0, 1.0)]
    cum = cumulative_miles(line)

    assert point_at_mile(line, cum, 0) == line[0]
    assert point_at_mile(line, cum, cum[-1] + 100) == line[-1]
    mid = point_at_mile(line, cum, cum[-1] / 2)
    assert mid[0] == pytest.approx(0.0, abs=1e-6)
    assert mid[1] == pytest.approx(0.5, abs=1e-6)


def _min_distance_km(point, route):
    return min(haversine_miles(point, p) for p in route) * 1.609344


def test_corridor_grid_stays_near_route_and_within_budget():
    # Straight ~300-mile east-west route, densely sampled.
    route = [(35.0, -100.0 + i * 0.05) for i in range(110)]

    grid = corridor_grid([route], max_distance_km=40, max_points=400)

    assert 0 < len(grid) <= 400
    assert all(_min_distance_km(p, route) <= 40.5 for p in grid)


def test_corridor_grid_for_tiny_route_still_returns_points():
    route = [(35.0, -100.0), (35.05, -100.05)]
    assert len(corridor_grid([route])) >= 1
