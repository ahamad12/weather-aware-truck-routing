"""The database must refuse bad rows even if application code forgets to check."""

from datetime import UTC, datetime

import pytest
from django.db import IntegrityError, transaction

from trips.models import Checkpoint, ForecastPoint, Route, Trip

pytestmark = pytest.mark.django_db

NOON = datetime(2026, 12, 24, 12, tzinfo=UTC)


def make_trip(**overrides):
    fields = {
        "origin_name": "Chicago, IL",
        "origin_lat": 41.88,
        "origin_lon": -87.63,
        "origin_time_zone": "America/Chicago",
        "destination_name": "Denver, CO",
        "destination_lat": 39.74,
        "destination_lon": -104.99,
        "departure_at": NOON,
        "load_lb": 35_000,
        "interval_miles": 25,
        "reason": "Lowest weather risk.",
    }
    return Trip.objects.create(**fields | overrides)


def make_route(trip, **overrides):
    fields = {
        "rank": 1,
        "source": Route.Source.PROVIDER,
        "distance_miles": 1004.0,
        "travel_minutes": 960.0,
        "low_miles": 1004.0,
        "moderate_miles": 0,
        "high_miles": 0,
        "severe_miles": 0,
        "no_travel_miles": 0,
        "geometry": {"type": "LineString", "coordinates": [[-87.63, 41.88], [-104.99, 39.74]]},
    }
    return Route.objects.create(trip=trip, **fields | overrides)


def make_checkpoint(route, **overrides):
    fields = {
        "sequence": 0,
        "mile": 0,
        "lat": 41.88,
        "lon": -87.63,
        "time_zone": "America/Chicago",
        "eta": NOON,
        "wind_mph": 10,
        "gust_mph": 15,
        "rain_in_per_hr": 0,
        "snow_in_per_hr": 0,
        "wind_level": 1,
        "rain_level": 1,
        "snow_level": 1,
        "gust_warning": False,
        "light_load_warning": False,
    }
    return Checkpoint.objects.create(route=route, **fields | overrides)


def assert_rejected(create):
    # atomic() keeps the failed statement from breaking the rest of the test's transaction.
    with pytest.raises(IntegrityError), transaction.atomic():
        create()


@pytest.mark.parametrize("load_lb", [0, 80_000])
def test_load_limits_are_accepted(load_lb):
    assert make_trip(load_lb=load_lb).load_lb == load_lb


@pytest.mark.parametrize(
    "overrides", [{"load_lb": -1}, {"load_lb": 80_001}, {"interval_miles": 20}]
)
def test_invalid_trip_is_rejected(overrides):
    assert_rejected(lambda: make_trip(**overrides))


@pytest.mark.parametrize("overrides", [{"rank": 0}, {"rank": 4}, {"source": "guessed"}])
def test_invalid_route_is_rejected(overrides):
    trip = make_trip()

    assert_rejected(lambda: make_route(trip, **overrides))


def test_two_routes_cannot_share_a_rank():
    trip = make_trip()
    make_route(trip)

    assert_rejected(lambda: make_route(trip))


@pytest.mark.parametrize("field", ["wind_level", "rain_level", "snow_level"])
@pytest.mark.parametrize("level", [0, 6])
def test_level_outside_one_to_five_is_rejected(field, level):
    route = make_route(make_trip())

    assert_rejected(lambda: make_checkpoint(route, **{field: level}))


def test_two_checkpoints_cannot_share_a_sequence():
    route = make_route(make_trip())
    make_checkpoint(route)

    assert_rejected(lambda: make_checkpoint(route))


def test_one_forecast_per_cell():
    def create():
        return ForecastPoint.objects.create(
            cell_lat=41.9, cell_lon=-87.6, start_hour=NOON, fetched_at=NOON, hourly={}
        )

    create()

    assert_rejected(create)


def test_routes_come_back_in_rank_order():
    trip = make_trip()
    make_route(trip, rank=2)
    make_route(trip, rank=1)

    assert [route.rank for route in trip.routes.all()] == [1, 2]


def test_deleting_a_trip_deletes_its_routes_and_checkpoints():
    trip = make_trip()
    make_checkpoint(make_route(trip))

    trip.delete()

    assert not Route.objects.exists()
    assert not Checkpoint.objects.exists()
