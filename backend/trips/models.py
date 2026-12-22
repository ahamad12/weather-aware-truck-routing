"""Database tables, as described in spec/data-model.md.

Values that can be worked out from stored ones (a checkpoint's overall level, a route's average
risk, which route is recommended) are not stored.
"""

import uuid

from django.db import models
from django.db.models import Q

from safety.risk import RiskLevel

INTERVAL_MILES_CHOICES = (10, 25, 50)
MAX_LOAD_LB = 80_000
MAX_ROUTES_PER_TRIP = 3
# Plain ints, so migrations do not import the rules module.
RISK_LEVEL_RANGE = (int(min(RiskLevel)), int(max(RiskLevel)))


class Trip(models.Model):
    """One planning request and its result. A snapshot: new input makes a new trip."""

    # A random id, so a shared link cannot be guessed by counting up.
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    origin_name = models.TextField()
    origin_lat = models.FloatField()
    origin_lon = models.FloatField()
    origin_time_zone = models.TextField()
    destination_name = models.TextField()
    destination_lat = models.FloatField()
    destination_lon = models.FloatField()

    departure_at = models.DateTimeField()
    load_lb = models.IntegerField()
    interval_miles = models.SmallIntegerField()
    reason = models.TextField()
    notices = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(interval_miles__in=INTERVAL_MILES_CHOICES),
                name="trip_interval_miles_valid",
            ),
            models.CheckConstraint(
                condition=Q(load_lb__range=(0, MAX_LOAD_LB)),
                name="trip_load_lb_valid",
            ),
        ]


class Route(models.Model):
    class Source(models.TextChoices):
        PROVIDER = "provider"
        GENERATED = "generated"

    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name="routes")
    rank = models.SmallIntegerField()
    source = models.CharField(max_length=9, choices=Source)
    distance_miles = models.FloatField()
    travel_minutes = models.FloatField()
    low_miles = models.FloatField()
    moderate_miles = models.FloatField()
    high_miles = models.FloatField()
    severe_miles = models.FloatField()
    no_travel_miles = models.FloatField()
    # Simplified GeoJSON line, for drawing only.
    geometry = models.JSONField()

    class Meta:
        ordering = ["rank"]
        constraints = [
            models.UniqueConstraint(fields=["trip", "rank"], name="route_rank_unique_per_trip"),
            models.CheckConstraint(
                condition=Q(rank__range=(1, MAX_ROUTES_PER_TRIP)), name="route_rank_valid"
            ),
            # `choices` is only checked by Django forms and serializers, so enforce it here too.
            models.CheckConstraint(
                condition=Q(source__in=["provider", "generated"]), name="route_source_valid"
            ),
        ]


class Checkpoint(models.Model):
    """A place on a route, with the weather it was scored on at the truck's arrival time."""

    route = models.ForeignKey(Route, on_delete=models.CASCADE, related_name="checkpoints")
    sequence = models.IntegerField()
    mile = models.FloatField()
    lat = models.FloatField()
    lon = models.FloatField()
    time_zone = models.TextField()
    eta = models.DateTimeField()
    wind_mph = models.FloatField()
    gust_mph = models.FloatField()
    rain_in_per_hr = models.FloatField()
    snow_in_per_hr = models.FloatField()
    wind_level = models.SmallIntegerField()
    rain_level = models.SmallIntegerField()
    snow_level = models.SmallIntegerField()
    gust_warning = models.BooleanField()
    light_load_warning = models.BooleanField()

    class Meta:
        ordering = ["sequence"]
        constraints = [
            models.UniqueConstraint(
                fields=["route", "sequence"], name="checkpoint_sequence_unique_per_route"
            ),
            models.CheckConstraint(
                condition=Q(wind_level__range=RISK_LEVEL_RANGE)
                & Q(rain_level__range=RISK_LEVEL_RANGE)
                & Q(snow_level__range=RISK_LEVEL_RANGE),
                name="checkpoint_levels_valid",
            ),
        ]


class ForecastPoint(models.Model):
    """Cached forecast for one 0.1 degree cell, shared by every trip that crosses it."""

    cell_lat = models.FloatField()
    cell_lon = models.FloatField()
    start_hour = models.DateTimeField()
    fetched_at = models.DateTimeField()
    # One list each for wind, gusts, rain and snow, starting at start_hour.
    hourly = models.JSONField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["cell_lat", "cell_lon"], name="forecast_cell_unique"),
        ]
