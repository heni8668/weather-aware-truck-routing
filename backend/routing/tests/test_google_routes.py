from datetime import datetime, timedelta, timezone

import pytest

from routing.services.errors import NoRouteFound, UpstreamError
from routing.services.google_routes import RoutesClient, are_similar, get_three_routes

from .fakes import FakeResponse, FakeSession, future, google_route_json, straight_line

ORIGIN, DEST = (32.7767, -96.797), (39.7392, -104.9903)
MAIN = straight_line(ORIGIN, DEST)
WEST = straight_line(ORIGIN, (39.7392, -105.6), n=50)  # diverges far from MAIN
EAST = straight_line((32.7767, -96.0), DEST, n=50)


def client_with(responder):
    session = FakeSession(responder)
    return RoutesClient("test-key", session=session), session


def test_parses_routes_and_scales_step_durations():
    payload = {
        "routes": [
            google_route_json(MAIN, 36_000, 1_067_000, steps=[(500_000, 1000), (567_000, 3000)]),
            google_route_json(WEST, 39_000, 1_100_000, description="US-287 N"),
        ]
    }
    client, _ = client_with(lambda *a: FakeResponse(200, payload))

    routes = client.compute(ORIGIN, DEST, future())

    assert len(routes) == 2
    first = routes[0]
    assert first.distance_m == 1_067_000
    assert first.duration_s == 36_000
    assert first.description == "I-35 N"
    assert first.points[0] == pytest.approx(ORIGIN, abs=1e-5)
    assert sum(s.duration_s for s in first.steps) == pytest.approx(36_000, abs=1)
    # Static step durations 1000:3000 keep their proportions after scaling.
    assert first.steps[0].duration_s == pytest.approx(9_000)


def test_sends_key_field_mask_and_future_departure():
    client, session = client_with(lambda *a: FakeResponse(200, {"routes": [google_route_json(MAIN, 100, 1000)]}))
    departure = future()

    client.compute(ORIGIN, DEST, departure)

    _, url, kwargs = session.calls[0]
    assert url.endswith("/directions/v2:computeRoutes")
    assert kwargs["headers"]["X-Goog-Api-Key"] == "test-key"
    assert "routes.polyline.encodedPolyline" in kwargs["headers"]["X-Goog-FieldMask"]
    body = kwargs["json"]
    assert body["travelMode"] == "DRIVE"
    assert body["computeAlternativeRoutes"] is True
    assert body["departureTime"] == departure.isoformat().replace("+00:00", "Z")


def test_past_departure_is_omitted_so_google_does_not_reject_it():
    client, session = client_with(lambda *a: FakeResponse(200, {"routes": [google_route_json(MAIN, 100, 1000)]}))

    client.compute(ORIGIN, DEST, datetime.now(timezone.utc) - timedelta(minutes=5))

    assert "departureTime" not in session.calls[0][2]["json"]


def test_rejected_key_raises_upstream_error():
    client, _ = client_with(lambda *a: FakeResponse(403, {"error": {"message": "API key not valid"}}))

    with pytest.raises(UpstreamError, match="API key"):
        client.compute(ORIGIN, DEST, future())


def test_empty_response_means_no_route():
    client, _ = client_with(lambda *a: FakeResponse(200, {}))

    with pytest.raises(NoRouteFound):
        client.compute(ORIGIN, DEST, future())


def test_are_similar():
    assert are_similar(MAIN, list(MAIN)) is True
    assert are_similar(MAIN, WEST) is False


def _variant_responder(by_variant):
    def respond(method, url, kwargs):
        body = kwargs["json"]
        modifiers = body.get("routeModifiers", {})
        key = "via" if body.get("intermediates") else next(iter(modifiers), "default")
        routes = by_variant.get(key, [])
        return FakeResponse(200, {"routes": routes} if routes else {})

    return respond


def test_tops_up_to_three_distinct_routes():
    client, session = client_with(
        _variant_responder(
            {
                "default": [google_route_json(MAIN, 36_000, 1_067_000)],
                "avoidHighways": [google_route_json(WEST, 50_000, 1_200_000, "US-84 W")],
                "avoidTolls": [google_route_json(MAIN, 36_100, 1_067_500)],  # near-duplicate
                "avoidFerries": [google_route_json(EAST, 40_000, 1_150_000, "US-75 N")],
            }
        )
    )

    routes = get_three_routes(client, ORIGIN, DEST, future())

    assert [r.id for r in routes] == ["A", "B", "C"]
    assert [r.label for r in routes] == ["Route A", "Route B", "Route C"]
    assert [r.duration_s for r in routes] == [36_000, 40_000, 50_000]  # sorted by time
    assert len(session.calls) == 6  # default + 3 modifiers + 2 detours, in parallel


def test_does_not_top_up_when_google_returns_three():
    client, session = client_with(
        _variant_responder(
            {
                "default": [
                    google_route_json(MAIN, 36_000, 1_067_000),
                    google_route_json(WEST, 39_000, 1_100_000),
                    google_route_json(EAST, 40_000, 1_150_000),
                ]
            }
        )
    )

    assert len(get_three_routes(client, ORIGIN, DEST, future())) == 3
    assert len(session.calls) == 1


def test_returns_single_route_when_no_distinct_alternative_exists():
    duplicate = [google_route_json(MAIN, 36_000, 1_067_000)]
    client, _ = client_with(
        _variant_responder(
            {"default": duplicate, "avoidHighways": duplicate, "avoidTolls": duplicate, "avoidFerries": []}
        )
    )

    routes = get_three_routes(client, ORIGIN, DEST, future())

    assert [r.id for r in routes] == ["A"]


def test_tops_up_with_detours_when_google_has_no_alternatives():
    # Long trips: Google returns one route and the avoid-variants repeat it.
    duplicate = [google_route_json(MAIN, 36_000, 1_067_000)]
    client, session = client_with(
        _variant_responder(
            {
                "default": duplicate,
                "avoidHighways": [google_route_json(WEST, 50_000, 1_200_000, "US-84 W")],
                "avoidTolls": duplicate,
                "avoidFerries": duplicate,
                "via": [google_route_json(EAST, 40_000, 1_150_000, "US-75 N")],
            }
        )
    )

    routes = get_three_routes(client, ORIGIN, DEST, future())

    assert [r.description for r in routes] == ["I-35 N", "US-75 N", "US-84 W"]
    detours = [c for c in session.calls if c[2]["json"].get("intermediates")]
    assert len(detours) == 2
    sides = []
    for call in detours:
        (stop,) = call[2]["json"]["intermediates"]
        assert stop["via"] is True
        lat = stop["location"]["latLng"]["latitude"]
        lng = stop["location"]["latLng"]["longitude"]
        # Which side of the origin->destination line the pass-through point is on.
        cross = (DEST[1] - ORIGIN[1]) * (lat - ORIGIN[0]) - (DEST[0] - ORIGIN[0]) * (lng - ORIGIN[1])
        sides.append(cross > 0)
    assert sorted(sides) == [False, True]
