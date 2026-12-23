import uuid

from django.http import Http404
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response

from .models import Trip
from .serializers import (
    PlaceQuerySerializer,
    PlaceSerializer,
    TripRequestSerializer,
    heatmap_to_dict,
    trip_to_dict,
)
from .services.heatmap import build_heatmap
from .services.places import suggest_places
from .services.planner import plan_trip
from .throttles import HeatmapThrottle, PlacesThrottle, TripsThrottle


@api_view(["GET"])
def health(request):
    return Response({"status": "ok"})


@api_view(["GET"])
@throttle_classes([PlacesThrottle])
def places(request):
    query = PlaceQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    suggestions = suggest_places(query.validated_data["q"])
    return Response(PlaceSerializer(suggestions, many=True).data)


@api_view(["POST"])
@throttle_classes([TripsThrottle])
def trips(request):
    request_data = TripRequestSerializer(data=request.data)
    request_data.is_valid(raise_exception=True)
    trip = plan_trip(request_data.to_input())
    return Response(trip_to_dict(trip), status=201)


def _saved_trip(trip_id: str) -> Trip:
    """The trip with this id, or a 404."""
    try:
        key = uuid.UUID(trip_id)
    except ValueError:
        raise Http404 from None
    try:
        return Trip.objects.get(pk=key)
    except Trip.DoesNotExist:
        raise Http404 from None


@api_view(["GET"])
def trip_detail(request, trip_id: str):
    return Response(trip_to_dict(_saved_trip(trip_id)))


@api_view(["GET"])
@throttle_classes([HeatmapThrottle])
def trip_heatmap(request, trip_id: str):
    return Response(heatmap_to_dict(build_heatmap(_saved_trip(trip_id))))
