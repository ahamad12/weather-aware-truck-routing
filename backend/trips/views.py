import uuid

from django.http import Http404
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response

from .models import Trip
from .serializers import (
    PlaceQuerySerializer,
    PlaceSerializer,
    TripRequestSerializer,
    trip_to_dict,
)
from .services.places import suggest_places
from .services.planner import plan_trip
from .throttles import PlacesThrottle, TripsThrottle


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


@api_view(["GET"])
def trip_detail(request, trip_id: str):
    try:
        key = uuid.UUID(trip_id)
    except ValueError:
        raise Http404 from None
    try:
        trip = Trip.objects.get(pk=key)
    except Trip.DoesNotExist:
        raise Http404 from None
    return Response(trip_to_dict(trip))
