from rest_framework.decorators import api_view
from rest_framework.response import Response

from .serializers import PlaceQuerySerializer, PlaceSerializer
from .services.places import suggest_places


@api_view(["GET"])
def health(request):
    return Response({"status": "ok"})


@api_view(["GET"])
def places(request):
    query = PlaceQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    suggestions = suggest_places(query.validated_data["q"])
    return Response(PlaceSerializer(suggestions, many=True).data)
