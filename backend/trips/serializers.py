"""Validate request input and shape response output."""

from datetime import UTC, datetime

from rest_framework import serializers

from providers.types import Place
from safety.ranking import RouteSummary
from safety.risk import RiskLevel

from .domain import TripInput
from .models import Checkpoint, Route, Trip
from .services.heatmap import Heatmap

INTERVAL_CHOICES = (10, 25, 50)
MAX_LOAD_LB = 80_000
# The lower 48 states as a box (R3), matching the Place schema in spec/openapi.yaml.
MIN_LAT, MAX_LAT = 24, 50
MIN_LON, MAX_LON = -125, -66


class StrictSerializer(serializers.Serializer):
    """Refuses fields it does not know, as the spec says (`additionalProperties: false`)."""

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        unknown = set(data) - set(self.fields)
        if unknown:
            raise serializers.ValidationError({name: "Unknown field." for name in sorted(unknown)})
        return value


class PlaceQuerySerializer(serializers.Serializer):
    q = serializers.CharField(min_length=3, max_length=200)


class PlaceSerializer(serializers.Serializer):
    name = serializers.CharField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()


class PlaceInputSerializer(StrictSerializer):
    name = serializers.CharField(min_length=1, max_length=200)
    lat = serializers.FloatField(min_value=MIN_LAT, max_value=MAX_LAT)
    lon = serializers.FloatField(min_value=MIN_LON, max_value=MAX_LON)


class TripRequestSerializer(StrictSerializer):
    """The body of POST /api/trips."""

    origin = PlaceInputSerializer()
    destination = PlaceInputSerializer()
    # The date and time at the origin, without a time zone. The planner turns it into UTC.
    departure_local = serializers.RegexField(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
    load_lb = serializers.IntegerField(min_value=0, max_value=MAX_LOAD_LB)
    interval_miles = serializers.ChoiceField(choices=INTERVAL_CHOICES)

    def to_input(self) -> TripInput:
        """The validated request as a plain object, so the services never see DRF."""
        data = self.validated_data
        return TripInput(
            origin=Place(**data["origin"]),
            destination=Place(**data["destination"]),
            departure_local=data["departure_local"],
            load_lb=data["load_lb"],
            interval_miles=int(data["interval_miles"]),
        )


def _name(level: int) -> str:
    """A stored level number as the name the API uses, such as `no_travel`."""
    return RiskLevel(level).name.lower()


def _iso(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _place(prefix: str, trip: Trip) -> dict:
    return {
        "name": getattr(trip, f"{prefix}_name"),
        "lat": getattr(trip, f"{prefix}_lat"),
        "lon": getattr(trip, f"{prefix}_lon"),
    }


def _checkpoint(checkpoint: Checkpoint) -> dict:
    return {
        "mile": checkpoint.mile,
        "lat": checkpoint.lat,
        "lon": checkpoint.lon,
        "time_zone": checkpoint.time_zone,
        "eta": _iso(checkpoint.eta),
        "level": _name(max(checkpoint.wind_level, checkpoint.rain_level, checkpoint.snow_level)),
        "wind_level": _name(checkpoint.wind_level),
        "rain_level": _name(checkpoint.rain_level),
        "snow_level": _name(checkpoint.snow_level),
        "gust_warning": checkpoint.gust_warning,
        "light_load_warning": checkpoint.light_load_warning,
        "wind_mph": checkpoint.wind_mph,
        "gust_mph": checkpoint.gust_mph,
        "rain_in_per_hr": checkpoint.rain_in_per_hr,
        "snow_in_per_hr": checkpoint.snow_in_per_hr,
    }


def _summary(route: Route) -> RouteSummary:
    """The route's stored miles as the ranking rules read them."""
    return RouteSummary(
        str(route.id),
        route.travel_minutes,
        {
            RiskLevel.LOW: route.low_miles,
            RiskLevel.MODERATE: route.moderate_miles,
            RiskLevel.HIGH: route.high_miles,
            RiskLevel.SEVERE: route.severe_miles,
            RiskLevel.NO_TRAVEL: route.no_travel_miles,
        },
    )


def _route(route: Route) -> dict:
    summary = _summary(route)
    return {
        "id": route.id,
        "rank": route.rank,
        "source": route.source,
        "distance_miles": route.distance_miles,
        "travel_minutes": route.travel_minutes,
        "average_risk": summary.average_risk,
        "miles_by_level": {
            level.name.lower(): miles for level, miles in summary.miles_by_level.items()
        },
        "geometry": route.geometry,
        "checkpoints": [_checkpoint(c) for c in route.checkpoints.all()],
    }


def heatmap_to_dict(heatmap: Heatmap) -> dict:
    """A heatmap in the shape of the API's `Heatmap`. Cells are longitude first, as in GeoJSON."""
    return {
        "start_at": _iso(heatmap.start_at),
        "cell_size_degrees": heatmap.cell_size_degrees,
        "cells": [[lon, lat] for lat, lon in heatmap.cells],
        "risk": heatmap.risk,
        "wind_mph": heatmap.wind_mph,
        "rain_in_per_hr": heatmap.rain_in_per_hr,
        "snow_in_per_hr": heatmap.snow_in_per_hr,
    }


def trip_to_dict(trip: Trip) -> dict:
    """A saved trip in the shape of the API's `Trip`, built from the database so that planning
    a trip and opening it again give identical answers."""
    routes = list(trip.routes.prefetch_related("checkpoints"))
    # Routes are stored best first, so the recommendation is the first one unless it is undrivable.
    best = routes[0] if routes else None
    recommended = best.id if best and _summary(best).is_drivable else None
    return {
        "id": str(trip.id),
        "origin": _place("origin", trip),
        "origin_time_zone": trip.origin_time_zone,
        "destination": _place("destination", trip),
        "departure_at": _iso(trip.departure_at),
        "load_lb": trip.load_lb,
        "interval_miles": trip.interval_miles,
        "recommended_route_id": recommended,
        "reason": trip.reason,
        "notices": trip.notices,
        "routes": [_route(r) for r in routes],
    }
