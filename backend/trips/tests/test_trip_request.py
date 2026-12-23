import pytest
from rest_framework.exceptions import ValidationError

from providers.types import Place
from trips.domain import TripInput
from trips.serializers import TripRequestSerializer

VALID = {
    "origin": {"name": "Denver, Colorado", "lat": 39.74, "lon": -104.98},
    "destination": {"name": "Chicago, Illinois", "lat": 41.88, "lon": -87.63},
    "departure_local": "2026-12-24T06:00",
    "load_lb": 35_000,
    "interval_miles": 25,
}


def validate(**changes):
    data = {**VALID, **changes}
    serializer = TripRequestSerializer(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.to_input()


def problems(**changes) -> dict:
    with pytest.raises(ValidationError) as raised:
        validate(**changes)
    return raised.value.detail


def test_a_valid_request_becomes_a_trip_input():
    assert validate() == TripInput(
        origin=Place("Denver, Colorado", 39.74, -104.98),
        destination=Place("Chicago, Illinois", 41.88, -87.63),
        departure_local="2026-12-24T06:00",
        load_lb=35_000,
        interval_miles=25,
    )


@pytest.mark.parametrize("load", [0, 80_000])
def test_the_ends_of_the_load_range_are_allowed(load):
    assert validate(load_lb=load).load_lb == load


@pytest.mark.parametrize("load", [-1, 80_001, 35_000.5, "heavy", None])
def test_a_load_outside_0_to_80000_or_not_a_whole_number_is_refused(load):
    assert "load_lb" in problems(load_lb=load)


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_the_three_checkpoint_distances_are_allowed(interval):
    assert validate(interval_miles=interval).interval_miles == interval


@pytest.mark.parametrize("interval", [0, 5, 15, 100, "25 miles", None])
def test_any_other_checkpoint_distance_is_refused(interval):
    assert "interval_miles" in problems(interval_miles=interval)


@pytest.mark.parametrize(
    "departure",
    [
        "2026-12-24",
        "2026-12-24 06:00",
        "2026-12-24T06:00:00",
        "2026-12-24T06:00Z",
        "soon",
        "",
        None,
    ],
)
def test_a_departure_that_is_not_a_local_date_and_time_is_refused(departure):
    assert "departure_local" in problems(departure_local=departure)


@pytest.mark.parametrize(
    ("place", "bad_field"),
    [
        ({"name": "x", "lat": 23.9, "lon": -100}, "lat"),
        ({"name": "x", "lat": 50.1, "lon": -100}, "lat"),
        ({"name": "x", "lat": 40, "lon": -125.1}, "lon"),
        ({"name": "x", "lat": 40, "lon": -65.9}, "lon"),
        ({"name": "", "lat": 40, "lon": -100}, "name"),
        ({"name": "x" * 201, "lat": 40, "lon": -100}, "name"),
        ({"lat": 40, "lon": -100}, "name"),
        ({"name": "x", "lon": -100}, "lat"),
        ({"name": "x", "lat": 40}, "lon"),
    ],
)
@pytest.mark.parametrize("which", ["origin", "destination"])
def test_a_place_outside_the_lower_48_or_missing_a_part_is_refused(which, place, bad_field):
    detail = problems(**{which: place})

    assert bad_field in detail[which]


def test_the_edges_of_the_lower_48_box_are_allowed():
    for lat, lon in [(24, -125), (50, -66)]:
        assert validate(origin={"name": "x", "lat": lat, "lon": lon}).origin.lat == lat


@pytest.mark.parametrize("missing", list(VALID))
def test_every_field_is_required(missing):
    data = {k: v for k, v in VALID.items() if k != missing}
    serializer = TripRequestSerializer(data=data)

    assert not serializer.is_valid()
    assert missing in serializer.errors


def test_unknown_fields_are_refused_rather_than_ignored():
    serializer = TripRequestSerializer(data={**VALID, "load": 5})

    assert not serializer.is_valid()
    assert "load" in serializer.errors


def test_unknown_fields_in_a_place_are_refused_too():
    detail = problems(origin={**VALID["origin"], "state": "CO"})

    assert "state" in detail["origin"]


def test_something_that_is_not_an_object_is_refused():
    serializer = TripRequestSerializer(data=["not", "an", "object"])

    assert not serializer.is_valid()
