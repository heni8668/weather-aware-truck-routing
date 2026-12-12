from datetime import timedelta

from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers

from .models import TripPlan

MAX_LOAD_LB = 150_000
DEPARTURE_PAST_GRACE = timedelta(hours=1)
# Departure + trip + the 48 h heatmap must stay inside Open-Meteo's 16-day forecast.
DEPARTURE_MAX_AHEAD = timedelta(days=7)
SAME_PLACE_DEGREES = 1e-4


class PlaceSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=200)
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lng = serializers.FloatField(min_value=-180, max_value=180)


class TripRequestSerializer(serializers.Serializer):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_time = serializers.DateTimeField()
    load_weight_lb = serializers.IntegerField(min_value=1, max_value=MAX_LOAD_LB)

    def validate_departure_time(self, value):
        raw = self.initial_data.get("departure_time")
        parsed = parse_datetime(raw) if isinstance(raw, str) else None
        if parsed is not None and parsed.tzinfo is None:
            raise serializers.ValidationError(
                "Include a timezone offset (e.g. 2026-12-13T08:00:00-06:00)."
            )
        now = timezone.now()
        if value < now - DEPARTURE_PAST_GRACE:
            raise serializers.ValidationError("Departure time is in the past.")
        if value > now + DEPARTURE_MAX_AHEAD:
            raise serializers.ValidationError("Departure must be within the next 7 days (forecast range).")
        return value

    def validate(self, attrs):
        o, d = attrs["origin"], attrs["destination"]
        if abs(o["lat"] - d["lat"]) < SAME_PLACE_DEGREES and abs(o["lng"] - d["lng"]) < SAME_PLACE_DEGREES:
            raise serializers.ValidationError({"destination": "Destination must differ from the origin."})
        return attrs


class TripPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = TripPlan
        fields = ["id", "created_at", "origin", "destination", "departure_time", "load_weight_lb", "result"]


class TripListItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = TripPlan
        fields = ["id", "created_at", "origin", "destination", "departure_time", "load_weight_lb"]
