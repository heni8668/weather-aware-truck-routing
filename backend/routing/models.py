import uuid

from django.db import models


class TripPlan(models.Model):
    """A planned trip: the user's inputs plus the computed routes and heatmap.

    Stored so every plan has a shareable link and can be reopened exactly as
    it was computed (forecasts change hour to hour).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    origin = models.JSONField(help_text='{"label", "lat", "lng"}')
    destination = models.JSONField(help_text='{"label", "lat", "lng"}')
    departure_time = models.DateTimeField()
    load_weight_lb = models.PositiveIntegerField()
    result = models.JSONField()
    heatmap = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.origin.get('label')} → {self.destination.get('label')} ({self.id})"
