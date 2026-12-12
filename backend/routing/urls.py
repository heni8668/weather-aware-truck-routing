from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health, name="health"),
    path("trips/", views.TripListCreateView.as_view(), name="trip-list"),
    path("trips/<uuid:pk>/", views.TripDetailView.as_view(), name="trip-detail"),
    path("trips/<uuid:pk>/heatmap/", views.trip_heatmap, name="trip-heatmap"),
]
