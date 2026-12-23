from datetime import UTC, datetime, timedelta

import pytest

from providers.types import Place
from safety.risk import RiskLevel, Weather
from trips.domain import TripInput
from trips.exceptions import BeyondForecast, InvalidInput, WeatherMissing
from trips.models import Checkpoint, Route, Trip
from trips.services.planner import plan_trip
from trips.tests.fakes import (
    CALM,
    DENVER,
    KANSAS_CITY,
    MODERATE_WIND,
    NO_TRAVEL_WIND,
    NOW,
    SEVERE_WIND,
    FakeFind,
    FakeWeather,
)
from trips.tests.routes import east_route

pytestmark = pytest.mark.django_db

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel


def trip_input(**changes) -> TripInput:
    fields = {
        "origin": DENVER,
        "destination": KANSAS_CITY,
        "departure_local": "2026-12-24T06:00",  # 13:00 UTC in Denver
        "load_lb": 20_000,
        "interval_miles": 25,
    } | changes
    return TripInput(**fields)


def plan(trip=None, *, find=None, weather=None, now=NOW):
    return plan_trip(
        trip or trip_input(),
        now=now,
        find=find or FakeFind(),
        weather=weather or FakeWeather(),
    )


def ranked(trip):
    return list(trip.routes.order_by("rank"))


# Ranking and the recommendation -----------------------------------------------------------


def test_routes_are_ranked_by_weather_risk_not_by_speed():
    weather = FakeWeather({40.0: SEVERE_WIND, 40.5: MODERATE_WIND, 41.0: CALM})  # fastest is worst

    trip = plan(weather=weather)

    assert [r.travel_minutes for r in ranked(trip)] == [120, 110, 100]
    assert [r.rank for r in ranked(trip)] == [1, 2, 3]


def test_the_reason_says_what_the_extra_time_buys():
    trip = plan(weather=FakeWeather({40.0: SEVERE_WIND, 40.5: MODERATE_WIND, 41.0: CALM}))

    assert trip.reason == "20 min longer than the fastest route, but avoids 100 Severe miles."


def test_when_the_fastest_route_is_also_the_safest_it_ranks_first():
    trip = plan(weather=FakeWeather({41.0: MODERATE_WIND}))

    assert [r.travel_minutes for r in ranked(trip)] == [100, 110, 120]
    assert trip.reason == "Tied for the lowest weather risk, and no other route is faster."


def test_when_every_route_crosses_no_travel_weather_the_trip_says_do_not_drive_but_still_ranks():
    trip = plan(weather=FakeWeather(default=NO_TRAVEL_WIND))

    assert trip.reason == "Do not drive: every route crosses No Travel weather."
    assert [r.rank for r in ranked(trip)] == [1, 2, 3]
    assert all(r.no_travel_miles > 0 for r in ranked(trip))


def test_a_route_with_no_travel_miles_ranks_below_one_with_only_severe_miles():
    weather = FakeWeather({40.0: NO_TRAVEL_WIND, 40.5: SEVERE_WIND, 41.0: SEVERE_WIND})

    trip = plan(weather=weather)

    assert ranked(trip)[-1].travel_minutes == 100  # the route with No Travel miles is last


def test_the_route_source_is_kept():
    find = FakeFind(sources=["provider", "provider", "generated"])

    trip = plan(find=find)

    assert {r.travel_minutes: r.source for r in trip.routes.all()} == {
        100: "provider",
        110: "provider",
        120: "generated",
    }


# What is saved ----------------------------------------------------------------------------


def test_a_route_is_saved_with_its_totals_miles_by_level_and_geometry():
    trip = plan(find=FakeFind([east_route(100, travel_s=6_000)]))

    [route] = ranked(trip)

    assert route.distance_miles == pytest.approx(100)
    assert route.travel_minutes == pytest.approx(100)
    assert route.low_miles == pytest.approx(100)
    assert (route.moderate_miles, route.high_miles, route.severe_miles) == (0, 0, 0)
    assert route.geometry["type"] == "LineString"
    assert len(route.geometry["coordinates"]) <= 2000
    first_lat, first_lon = east_route(100).points[0]
    assert route.geometry["coordinates"][0] == [first_lon, first_lat]  # longitude first


def test_miles_by_level_add_up_to_the_route_length():
    weather = FakeWeather({40.0: SEVERE_WIND})
    trip = plan(find=FakeFind([east_route(100, lat=40.0)]), weather=weather)

    [route] = ranked(trip)

    total = (
        route.low_miles
        + route.moderate_miles
        + route.high_miles
        + route.severe_miles
        + route.no_travel_miles
    )
    assert total == pytest.approx(route.distance_miles)
    assert route.severe_miles == pytest.approx(100)


def test_checkpoints_are_saved_in_order_with_their_weather_and_eta():
    trip = plan(find=FakeFind([east_route(100, travel_s=6_000)]))

    [route] = ranked(trip)
    checkpoints = list(route.checkpoints.all())

    assert [c.sequence for c in checkpoints] == [0, 1, 2, 3, 4]
    assert [round(c.mile) for c in checkpoints] == [0, 25, 50, 75, 100]
    assert checkpoints[0].eta == trip.departure_at
    assert checkpoints[-1].eta == trip.departure_at + timedelta(seconds=6_000)
    first = checkpoints[0]
    assert (first.wind_mph, first.gust_mph, first.rain_in_per_hr, first.snow_in_per_hr) == (
        5,
        8,
        0,
        0,
    )
    assert (first.wind_level, first.rain_level, first.snow_level) == (1, 1, 1)


def test_the_trip_keeps_what_was_asked_and_the_departure_in_utc():
    trip = plan(trip_input(load_lb=22_000, interval_miles=50))

    assert (trip.origin_name, trip.origin_lat, trip.origin_lon) == (
        "Denver, Colorado",
        39.74,
        -104.98,
    )
    assert trip.destination_name == "Kansas City, Missouri"
    assert (trip.load_lb, trip.interval_miles) == (22_000, 50)
    assert trip.origin_time_zone == "America/Denver"
    assert trip.departure_at == datetime(2026, 12, 24, 13, 0, tzinfo=UTC)  # 06:00 MST


def test_a_trip_crossing_time_zones_gives_each_checkpoint_its_own_zone():
    # 530 miles east from Colorado into Nebraska and Kansas.
    route = east_route(530, travel_s=30_000, lat=40.0, lon0=-105.0)

    trip = plan(find=FakeFind([route]))

    zones = [c.time_zone for c in Checkpoint.objects.filter(route__trip=trip).order_by("sequence")]
    assert zones[0] == "America/Denver"
    assert zones[-1] == "America/Chicago"
    assert zones == sorted(zones, key=lambda z: z != "America/Denver")  # Denver ones come first


def test_a_checkpoint_over_open_water_takes_the_zone_of_the_one_before(monkeypatch):
    zones = iter(["America/Denver", "America/Denver", None, "America/Chicago", "America/Chicago"])

    def zone_at(lat, lon):
        zone = next(zones, "America/Chicago")
        if zone is None:
            raise ValueError("open water")
        return zone

    monkeypatch.setattr("trips.services.planner.time_zone_at", zone_at)

    trip = plan(find=FakeFind([east_route(100)]))

    # The first lookup is the origin's, then one per checkpoint.
    saved = Checkpoint.objects.filter(route__trip=trip).order_by("sequence")
    assert [c.time_zone for c in saved] == [
        "America/Denver",
        "America/Denver",
        "America/Chicago",
        "America/Chicago",
        "America/Chicago",
    ]


# Weather rules through the whole planner ---------------------------------------------------


@pytest.mark.parametrize(
    ("wind", "load", "expected"),
    [
        (50, 30_000, SEVERE),  # R15: Severe wind is only No Travel above 30,000 lb
        (50, 30_001, NO_TRAVEL),
        (40, 40_000, HIGH),  # R16: High wind is only Severe above 40,000 lb
        (40, 40_001, SEVERE),
        (28, 80_000, MODERATE),  # Moderate wind is never raised by load
    ],
)
def test_the_load_rules_decide_the_wind_level(wind, load, expected):
    weather = FakeWeather(default=Weather(wind, wind + 2, 0, 0))

    trip = plan(trip_input(load_lb=load), find=FakeFind([east_route(100)]), weather=weather)

    levels = set(Checkpoint.objects.filter(route__trip=trip).values_list("wind_level", flat=True))
    assert levels == {int(expected)}


def test_the_worst_of_wind_rain_and_snow_decides_the_route_risk():
    stormy = Weather(wind_mph=5, gust_mph=8, rain_in_per_hr=0.6, snow_in_per_hr=0)  # Severe rain
    trip = plan(find=FakeFind([east_route(100)]), weather=FakeWeather(default=stormy))

    [route] = ranked(trip)

    assert route.severe_miles == pytest.approx(100)
    assert {c.wind_level for c in Checkpoint.objects.filter(route=route)} == {int(LOW)}
    assert {c.rain_level for c in Checkpoint.objects.filter(route=route)} == {int(SEVERE)}


def test_gust_and_light_load_warnings_are_saved():
    gusty = Weather(wind_mph=20, gust_mph=40, rain_in_per_hr=0, snow_in_per_hr=0)
    trip = plan(
        trip_input(load_lb=10_000),
        find=FakeFind([east_route(100)]),
        weather=FakeWeather(default=gusty),
    )

    saved = Checkpoint.objects.filter(route__trip=trip)

    assert all(c.gust_warning and c.light_load_warning for c in saved)
    assert {c.wind_level for c in saved} == {int(LOW)}  # warnings never change the level


# Notices ----------------------------------------------------------------------------------


def test_an_ordinary_trip_has_no_notices():
    assert plan().notices == []


def test_fewer_than_three_routes_is_noted():
    trip = plan(find=FakeFind([east_route(100)], fewer_than_three=True))

    assert trip.notices == ["fewer_than_three_routes"]


@pytest.mark.parametrize(
    ("load", "noted"), [(45_000, False), (45_001, True), (80_000, True)]
)  # the empty truck is assumed to weigh 35,000 lb
def test_a_total_weight_over_80000_lb_is_noted(load, noted):
    trip = plan(trip_input(load_lb=load))

    assert ("over_80000_lb_total" in trip.notices) is noted


def test_estimated_weather_is_noted():
    trip = plan(weather=FakeWeather(estimated=True))

    assert trip.notices == ["weather_estimated"]


def test_notices_come_in_a_fixed_order():
    trip = plan(
        trip_input(load_lb=60_000),
        find=FakeFind([east_route(100)], fewer_than_three=True),
        weather=FakeWeather(estimated=True),
    )

    assert trip.notices == ["fewer_than_three_routes", "over_80000_lb_total", "weather_estimated"]


# What the services are asked ----------------------------------------------------------------


def test_the_router_gets_the_load_plus_an_empty_truck():
    find = FakeFind()

    plan(trip_input(load_lb=22_000), find=find)

    origin, destination, gross_lb = find.calls[0]
    assert origin == (DENVER.lat, DENVER.lon)
    assert destination == (KANSAS_CITY.lat, KANSAS_CITY.lon)
    assert gross_lb == 57_000


def test_one_weather_request_covers_every_checkpoint_of_every_route():
    weather = FakeWeather()

    plan(weather=weather)

    assert len(weather.calls) == 1
    samples, now = weather.calls[0]
    assert len(samples) == 15  # 5 checkpoints on each of 3 routes
    assert now == NOW


def test_the_first_weather_sample_is_the_departure_and_the_last_arrives_after_the_travel_time():
    weather = FakeWeather()

    trip = plan(weather=weather)

    samples, _ = weather.calls[0]
    assert samples[0][2] == trip.departure_at
    assert samples[4][2] == trip.departure_at + timedelta(seconds=6_000)  # the fastest route's end


# Refusing a trip ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("local", "now", "allowed"),
    [
        ("2026-12-23T02:59", NOW, False),  # 09:59 UTC, a minute ago
        ("2026-12-23T03:00", NOW, True),  # 10:00 UTC, right now
        ("2026-12-23T03:00", NOW.replace(second=40), True),  # the current minute still counts
        ("2026-12-23T02:59", NOW.replace(second=40), False),
    ],
)
def test_a_departure_in_the_past_is_refused(local, now, allowed):
    find = FakeFind()

    if allowed:
        plan(trip_input(departure_local=local), find=find, now=now)
        return
    with pytest.raises(InvalidInput) as raised:
        plan(trip_input(departure_local=local), find=find, now=now)

    assert "departure_local" in raised.value.fields
    assert find.calls == []


def test_a_departure_the_clocks_skip_is_refused_before_any_routing():
    find = FakeFind()

    with pytest.raises(InvalidInput) as raised:
        plan(trip_input(departure_local="2027-03-14T02:30"), find=find)

    assert "departure_local" in raised.value.fields
    assert find.calls == []


def test_a_departure_that_happens_twice_uses_the_first_one():
    trip = plan(
        trip_input(origin=Place("Chicago", 41.88, -87.63), departure_local="2026-11-01T01:30"),
        now=datetime(2026, 10, 30, 12, 0, tzinfo=UTC),
    )

    assert trip.origin_time_zone == "America/Chicago"
    assert trip.departure_at == datetime(2026, 11, 1, 6, 30, tzinfo=UTC)  # CDT, not CST


def test_a_departure_after_the_forecast_ends_is_refused_before_any_routing():
    find = FakeFind()

    with pytest.raises(BeyondForecast):
        plan(trip_input(departure_local="2027-01-08T00:00"), find=find)  # the forecast ends 7 Jan

    assert find.calls == []


def test_a_departure_on_the_last_forecast_day_is_allowed():
    trip = plan(trip_input(departure_local="2027-01-07T12:00"))

    assert trip.departure_at == datetime(2027, 1, 7, 19, 0, tzinfo=UTC)


@pytest.mark.parametrize("destination", [DENVER, Place("Next door", 39.7465, -104.98)])
def test_an_origin_and_destination_less_than_a_mile_apart_are_refused(destination):
    find = FakeFind()

    with pytest.raises(InvalidInput) as raised:
        plan(trip_input(destination=destination), find=find)

    assert "destination" in raised.value.fields
    assert find.calls == []


def test_places_a_few_miles_apart_are_fine():
    plan(trip_input(destination=Place("Nearby", 39.81, -104.98)))  # about 5 miles


def test_an_origin_in_open_water_is_refused():
    gulf = Place("Gulf of Mexico", 25.5, -90.0)

    with pytest.raises(InvalidInput) as raised:
        plan(trip_input(origin=gulf))

    assert "origin" in raised.value.fields


# Nothing is saved when a trip fails -------------------------------------------------------


@pytest.mark.parametrize(
    "error",
    [
        BeyondForecast("The trip arrives after the forecast ends."),
        WeatherMissing(),
    ],
)
def test_a_weather_failure_saves_nothing(error):
    with pytest.raises(type(error)):
        plan(weather=FakeWeather(error=error))

    assert (Trip.objects.count(), Route.objects.count(), Checkpoint.objects.count()) == (0, 0, 0)


def test_a_failure_while_saving_leaves_nothing_behind(monkeypatch):
    def fail(*args, **kwargs):
        raise RuntimeError("database went away")

    monkeypatch.setattr(Checkpoint.objects, "bulk_create", fail)

    with pytest.raises(RuntimeError):
        plan()

    assert (Trip.objects.count(), Route.objects.count()) == (0, 0)


def test_a_routing_failure_saves_nothing():
    def no_route(*args):
        raise LookupError("no route")

    with pytest.raises(LookupError):
        plan(find=no_route)

    assert Trip.objects.count() == 0
