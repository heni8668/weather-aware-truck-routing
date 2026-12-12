from datetime import datetime, timedelta, timezone

import pytest
from rest_framework.test import APIClient

from routing.models import TripPlan
from routing.services import clients
from routing.services.errors import NoRouteFound, UpstreamError

from .test_planner import SpyWeatherClient, north_route, routes_client

pytestmark = pytest.mark.django_db

DALLAS = {"label": "Dallas, TX", "lat": 35.0, "lng": -100.0}
DENVER = {"label": "Denver, CO", "lat": 35.9, "lng": -100.0}


def iso(dt):
    return dt.isoformat()


def tomorrow():
    return (datetime.now(timezone.utc) + timedelta(days=1)).replace(minute=0, second=0, microsecond=0)


def body(**overrides):
    data = {
        "origin": DALLAS,
        "destination": DENVER,
        "departure_time": iso(tomorrow()),
        "load_weight_lb": 42_000,
    }
    data.update(overrides)
    return data


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(
        clients, "get_routes_client",
        lambda: routes_client(north_route(-100.0, 60, 3600), north_route(-100.6, 70, 4200)),
    )
    monkeypatch.setattr(clients, "get_weather_client", lambda: SpyWeatherClient())
    return APIClient()


def test_create_trip_saves_and_returns_plan(api):
    response = api.post("/api/trips/", body(), format="json")

    assert response.status_code == 201, response.json()
    data = response.json()
    assert "25" in data["result"]["intervals"]
    assert data["origin"]["label"] == "Dallas, TX"
    assert TripPlan.objects.filter(pk=data["id"]).exists()

    again = api.get(f"/api/trips/{data['id']}/")
    assert again.status_code == 200
    assert again.json()["result"] == data["result"]


def test_unknown_trip_is_404(api):
    assert api.get("/api/trips/00000000-0000-0000-0000-000000000000/").status_code == 404


@pytest.mark.parametrize(
    "departure",
    [
        lambda: iso(datetime.now(timezone.utc) - timedelta(hours=2)),
        lambda: iso(datetime.now(timezone.utc) + timedelta(days=8)),
        lambda: tomorrow().replace(tzinfo=None).isoformat(),  # naive: no offset
    ],
    ids=["two-hours-ago", "eight-days-ahead", "naive"],
)
def test_rejects_bad_departure_times(api, departure):
    response = api.post("/api/trips/", body(departure_time=departure()), format="json")

    assert response.status_code == 400
    assert "departure_time" in response.json()


def test_departure_with_offset_is_stored_in_utc(api):
    local = tomorrow().astimezone(timezone(timedelta(hours=-6)))

    response = api.post("/api/trips/", body(departure_time=local.isoformat()), format="json")

    assert response.status_code == 201
    returned = datetime.fromisoformat(response.json()["departure_time"].replace("Z", "+00:00"))
    assert returned == tomorrow()
    assert returned.utcoffset() == timedelta(0)


@pytest.mark.parametrize("weight", [0, 150_001])
def test_rejects_out_of_range_weight(api, weight):
    response = api.post("/api/trips/", body(load_weight_lb=weight), format="json")

    assert response.status_code == 400
    assert "load_weight_lb" in response.json()


def test_rejects_identical_origin_and_destination(api):
    response = api.post("/api/trips/", body(destination=DALLAS), format="json")

    assert response.status_code == 400


def test_upstream_failure_is_a_readable_502(api, monkeypatch):
    def broken():
        raise UpstreamError("The routing service rejected our API key.")

    monkeypatch.setattr(clients, "get_routes_client", broken)

    response = api.post("/api/trips/", body(), format="json")

    assert response.status_code == 502
    assert response.json() == {"detail": "The routing service rejected our API key."}


def test_unreachable_destination_is_422(api, monkeypatch):
    class NoRoutes:
        def compute(self, *args, **kwargs):
            raise NoRouteFound("nothing")

    monkeypatch.setattr(clients, "get_routes_client", lambda: NoRoutes())

    response = api.post("/api/trips/", body(), format="json")

    assert response.status_code == 422
    assert response.json() == {"detail": "No drivable route found between these locations."}


def test_heatmap_is_computed_once_then_served_from_the_database(api, monkeypatch):
    trip_id = api.post("/api/trips/", body(), format="json").json()["id"]
    weather = SpyWeatherClient()
    monkeypatch.setattr(clients, "get_weather_client", lambda: weather)

    first = api.get(f"/api/trips/{trip_id}/heatmap/")
    second = api.get(f"/api/trips/{trip_id}/heatmap/")

    assert first.status_code == 200
    assert len(first.json()["times"]) == 49
    assert second.json() == first.json()
    assert len(weather.windows) == 1
    assert TripPlan.objects.get(pk=trip_id).heatmap is not None


def test_heatmap_weather_outage_is_a_readable_502(api, monkeypatch):
    trip_id = api.post("/api/trips/", body(), format="json").json()["id"]

    class Down:
        def hourly(self, *args):
            raise UpstreamError("The weather service is unreachable. Please try again.")

    monkeypatch.setattr(clients, "get_weather_client", lambda: Down())

    response = api.get(f"/api/trips/{trip_id}/heatmap/")

    assert response.status_code == 502
    assert response.json() == {"detail": "The weather service is unreachable. Please try again."}


def test_list_returns_ten_newest_without_results(api):
    for i in range(12):
        TripPlan.objects.create(
            origin=DALLAS, destination=DENVER, departure_time=tomorrow(), load_weight_lb=1000 + i, result={"big": True}
        )

    response = api.get("/api/trips/")

    assert response.status_code == 200
    items = response.json()
    assert len(items) == 10
    assert items[0]["load_weight_lb"] == 1011  # newest first
    assert "result" not in items[0]
