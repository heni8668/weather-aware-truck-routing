import uuid
from datetime import datetime, timezone

import pytest

from routing.models import TripPlan


@pytest.mark.django_db
def test_trip_plan_roundtrip():
    plan = TripPlan.objects.create(
        origin={"label": "Dallas, TX", "lat": 32.7767, "lng": -96.797},
        destination={"label": "Denver, CO", "lat": 39.7392, "lng": -104.9903},
        departure_time=datetime(2026, 12, 13, 14, 0, tzinfo=timezone.utc),
        load_weight_lb=42000,
        result={"routes": []},
    )

    plan = TripPlan.objects.get(pk=plan.pk)

    assert isinstance(plan.id, uuid.UUID)
    assert plan.heatmap is None
    assert plan.result == {"routes": []}
