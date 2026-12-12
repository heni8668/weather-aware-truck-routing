from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response

from .models import TripPlan
from .serializers import TripListItemSerializer, TripPlanSerializer, TripRequestSerializer
from .services import clients
from .services.errors import NoRouteFound, UpstreamError
from .services.heatmap import build_heatmap
from .services.planner import plan_trip

RECENT_TRIPS = 10
NO_ROUTE_MESSAGE = "No drivable route found between these locations."


@api_view(["GET"])
def health(request: Request) -> Response:
    """Liveness probe for the hosting platform and the frontend."""
    return Response({"status": "ok"})


class TripListCreateView(generics.ListCreateAPIView):
    """GET: the most recent trips (summary). POST: plan and save a new trip."""

    def get_queryset(self):
        return TripPlan.objects.all()[:RECENT_TRIPS]

    def get_serializer_class(self):
        return TripListItemSerializer if self.request.method == "GET" else TripRequestSerializer

    def create(self, request: Request, *args, **kwargs) -> Response:
        serializer = TripRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        origin, destination = data["origin"], data["destination"]

        try:
            result = plan_trip(
                (origin["lat"], origin["lng"]),
                (destination["lat"], destination["lng"]),
                data["departure_time"],
                data["load_weight_lb"],
                clients.get_routes_client(),
                clients.get_weather_client(),
            )
        except NoRouteFound:
            return Response({"detail": NO_ROUTE_MESSAGE}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
        except UpstreamError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        trip = TripPlan.objects.create(
            origin=origin,
            destination=destination,
            departure_time=data["departure_time"],
            load_weight_lb=data["load_weight_lb"],
            result=result,
        )
        return Response(TripPlanSerializer(trip).data, status=status.HTTP_201_CREATED)


class TripDetailView(generics.RetrieveAPIView):
    queryset = TripPlan.objects.all()
    serializer_class = TripPlanSerializer


@api_view(["GET"])
def trip_heatmap(request: Request, pk) -> Response:
    """Corridor heatmap (hours 0–48). Computed on first request, then stored."""
    trip = get_object_or_404(TripPlan, pk=pk)
    if trip.heatmap is None:
        polylines = [route["polyline"] for route in trip.result.get("routes", [])]
        try:
            trip.heatmap = build_heatmap(
                polylines, trip.departure_time, trip.load_weight_lb, clients.get_weather_client()
            )
        except UpstreamError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        trip.save(update_fields=["heatmap"])
    return Response(trip.heatmap)
