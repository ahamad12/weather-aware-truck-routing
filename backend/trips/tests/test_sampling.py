import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from providers.errors import ProviderUnavailable
from providers.routing import fetch_truck_routes
from providers.types import ProviderRoute
from safety.ranking import ScoredCheckpoint, summarise_route
from safety.risk import RiskLevel
from trips.services.geometry import haversine_m
from trips.services.sampling import place_checkpoints
from trips.tests.routes import M, east_route

DEPARTURE = datetime(2026, 12, 24, 13, 0, tzinfo=UTC)
FIXTURE = Path(__file__).parents[2] / "providers" / "tests" / "fixtures" / "tomtom_routes.json"


def miles_of(checkpoints):
    return [c.mile for c in checkpoints]


# Spacing ------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("interval", "expected"),
    [
        (10, [*range(0, 237, 10), 237]),
        (25, [*range(0, 237, 25), 237]),
        (50, [*range(0, 237, 50), 237]),
    ],
)
def test_checkpoints_sit_at_the_start_every_interval_and_the_destination(interval, expected):
    checkpoints = place_checkpoints(east_route(237), interval, DEPARTURE)

    assert miles_of(checkpoints) == pytest.approx(expected)


def test_a_route_that_is_an_exact_multiple_has_no_duplicate_last_checkpoint():
    assert miles_of(place_checkpoints(east_route(100), 25, DEPARTURE)) == pytest.approx(
        [0, 25, 50, 75, 100]
    )


def test_a_route_a_little_over_a_multiple_gets_both_checkpoints():
    assert miles_of(place_checkpoints(east_route(100.5), 25, DEPARTURE)) == pytest.approx(
        [0, 25, 50, 75, 100, 100.5]
    )


def test_a_route_shorter_than_the_interval_has_just_the_two_ends():
    assert miles_of(place_checkpoints(east_route(7), 25, DEPARTURE)) == pytest.approx([0, 7])


def test_miles_are_always_strictly_increasing():
    for miles in (7, 10, 50, 99.99, 100, 100.01, 237.4):
        for interval in (10, 25, 50):
            found = miles_of(place_checkpoints(east_route(miles), interval, DEPARTURE))
            assert all(a < b for a, b in zip(found, found[1:], strict=False)), (miles, interval)


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_risk_miles_add_up_to_the_route_length(interval):
    route = east_route(237.4)
    checkpoints = place_checkpoints(route, interval, DEPARTURE)
    # Give every other checkpoint a different level so the miles are split across levels.
    levels = [RiskLevel.LOW, RiskLevel.SEVERE, RiskLevel.NO_TRAVEL, RiskLevel.MODERATE]
    scored = [ScoredCheckpoint(c.mile, levels[i % 4]) for i, c in enumerate(checkpoints)]

    summary = summarise_route("a", 600, scored)

    assert summary.total_miles == pytest.approx(route.distance_m / M)
    assert sum(summary.miles_by_level.values()) == pytest.approx(237.4)


# ETAs ---------------------------------------------------------------------------------------


def test_the_first_eta_is_the_departure_and_the_last_is_departure_plus_travel_time():
    route = east_route(237.4, travel_s=13_498)

    checkpoints = place_checkpoints(route, 25, DEPARTURE)

    assert checkpoints[0].eta == DEPARTURE
    assert checkpoints[-1].eta == DEPARTURE + timedelta(seconds=13_498)
    assert all(c.eta.utcoffset() == timedelta(0) for c in checkpoints)


def test_etas_follow_the_routes_own_times_and_not_a_steady_speed():
    # 50 miles in 3 hours (slow, hilly), then 50 miles in 50 minutes (fast, flat).
    route = east_route(100, marks=[(0, 0), (50, 3 * 3600), (100, 3 * 3600 + 50 * 60)])

    checkpoints = place_checkpoints(route, 25, DEPARTURE)

    hours = [(c.eta - DEPARTURE).total_seconds() / 3600 for c in checkpoints]
    assert hours == pytest.approx([0, 1.5, 3, 3 + 25 / 60, 3 + 50 / 60])
    # A steady speed would put mile 25 a quarter of the way through the whole trip.
    assert hours[1] != pytest.approx(0.25 * hours[-1])


def test_etas_never_go_backwards():
    route = east_route(300, marks=[(0, 0), (40, 4_000), (120, 9_000), (300, 20_000)])

    etas = [c.eta for c in place_checkpoints(route, 10, DEPARTURE)]

    assert etas == sorted(etas)
    assert len(set(etas)) == len(etas)


def test_a_progress_mark_at_the_very_start_or_end_that_disagrees_with_the_totals_is_overruled():
    # The route's own total time wins, so the last ETA always equals departure plus travel time.
    route = east_route(100, travel_s=7_200, marks=[(0, 5), (100, 7_300)])

    checkpoints = place_checkpoints(route, 50, DEPARTURE)

    assert checkpoints[0].eta == DEPARTURE
    assert checkpoints[-1].eta == DEPARTURE + timedelta(seconds=7_200)


@pytest.mark.parametrize(
    "marks",
    [
        [(0, 0), (50, 4_000), (70, 3_000), (100, 7_200)],  # backwards in time
        [(0, 0), (50, 9_000), (100, 7_200)],  # past the route's own travel time
    ],
)
def test_progress_marks_that_contradict_each_other_are_the_routing_services_fault(marks):
    route = east_route(100, marks=marks)

    with pytest.raises(ProviderUnavailable) as raised:
        place_checkpoints(route, 25, DEPARTURE)

    assert raised.value.service == "routing"


def test_a_route_with_no_progress_marks_runs_at_a_steady_speed():
    route = east_route(100, travel_s=7_200)
    route = ProviderRoute(route.points, route.distance_m, route.travel_s, ())

    checkpoints = place_checkpoints(route, 25, DEPARTURE)

    assert [(c.eta - DEPARTURE).total_seconds() for c in checkpoints] == pytest.approx(
        [0, 1_800, 3_600, 5_400, 7_200]
    )


# Positions ----------------------------------------------------------------------------------


def test_checkpoints_lie_along_the_route_at_the_right_fraction_of_its_length():
    route = east_route(200)
    checkpoints = place_checkpoints(route, 50, DEPARTURE)

    assert (checkpoints[0].lat, checkpoints[0].lon) == route.points[0]
    assert (checkpoints[-1].lat, checkpoints[-1].lon) == route.points[-1]
    whole = haversine_m(route.points[0], route.points[-1])
    for c in checkpoints:
        assert c.lat == pytest.approx(40.0)
        # A line along a parallel is not straight, so a chord of 80 km is a few metres off.
        assert haversine_m(route.points[0], (c.lat, c.lon)) == pytest.approx(
            whole * c.mile / 200, rel=1e-3
        )


def test_miles_follow_the_stated_length_even_when_the_drawn_line_is_a_little_longer():
    route = east_route(200, polyline_scale=1.02)

    checkpoints = place_checkpoints(route, 50, DEPARTURE)

    assert miles_of(checkpoints) == pytest.approx([0, 50, 100, 150, 200])
    # The destination checkpoint is the end of the drawn line.
    assert (checkpoints[-1].lat, checkpoints[-1].lon) == route.points[-1]
    whole = haversine_m(route.points[0], route.points[-1])
    middle = haversine_m(route.points[0], (checkpoints[2].lat, checkpoints[2].lon))
    assert middle == pytest.approx(whole / 2, rel=1e-3)


def test_a_repeated_point_where_legs_meet_changes_nothing():
    route = east_route(100)
    points = (*route.points[:100], route.points[99], *route.points[100:])
    route_with_repeat = ProviderRoute(points, route.distance_m, route.travel_s, route.progress)

    plain = place_checkpoints(route, 25, DEPARTURE)
    repeated = place_checkpoints(route_with_repeat, 25, DEPARTURE)

    for a, b in zip(plain, repeated, strict=True):
        assert (a.mile, a.eta) == (b.mile, b.eta)
        assert (a.lat, a.lon) == pytest.approx((b.lat, b.lon), abs=1e-4)


# Real data ----------------------------------------------------------------------------------


def trimmed_tomtom_route(settings) -> ProviderRoute:
    settings.TOMTOM_API_KEY = "test-key"
    body = json.loads(FIXTURE.read_text())
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=body)))
    return fetch_truck_routes((39.0997, -94.5786), (38.627, -90.1994), 70_000, client=client)[0]


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_a_real_tomtom_route(settings, interval):
    route = trimmed_tomtom_route(settings)

    checkpoints = place_checkpoints(route, interval, DEPARTURE)

    assert checkpoints[0].eta == DEPARTURE
    assert checkpoints[-1].eta == DEPARTURE + timedelta(seconds=route.travel_s)
    assert checkpoints[-1].mile == pytest.approx(route.distance_m / M)
    assert (checkpoints[0].lat, checkpoints[0].lon) == route.points[0]
    assert (checkpoints[-1].lat, checkpoints[-1].lon) == route.points[-1]
    inner = miles_of(checkpoints)[:-1]
    assert inner == [float(m) for m in range(0, int(inner[-1]) + 1, interval)]  # exactly
    assert [c.eta for c in checkpoints] == sorted(c.eta for c in checkpoints)


# Bad input ----------------------------------------------------------------------------------


@pytest.mark.parametrize("interval", [0, -10])
def test_an_interval_that_is_not_positive_is_refused(interval):
    with pytest.raises(ValueError):
        place_checkpoints(east_route(100), interval, DEPARTURE)


def test_a_departure_without_a_time_zone_is_refused():
    with pytest.raises(ValueError):
        place_checkpoints(east_route(100), 25, datetime(2026, 12, 24, 13, 0))
