import pytest

from providers.errors import NoRouteFound, ProviderUnavailable
from providers.types import ProgressMark, ProviderRoute
from trips.domain import CandidateRoute
from trips.services.geometry import haversine_m, resample, route_length_m
from trips.services.routing import find_routes, select_distinct

ORIGIN = (40.0, -100.0)
DESTINATION = (40.0, -98.0)  # about 170 km east
M_PER_DEG_LAT = 111_195


def route_through(*corners, travel_s: float | None = None) -> ProviderRoute:
    """A route along straight lines between the corners, with points every 500 m."""
    points = tuple(resample(list(corners), 500))
    length = route_length_m(points)
    seconds = travel_s if travel_s is not None else length / 25
    marks = (ProgressMark(0, 0, 0), ProgressMark(len(points) - 1, length, seconds))
    return ProviderRoute(points, length, seconds, marks)


def lane(north_km: float, travel_s: float | None, *, east_end: float = -98.0) -> ProviderRoute:
    """A west-to-east route `north_km` north of the origin, so lanes never share road."""
    lat = 40.0 + north_km * 1000 / M_PER_DEG_LAT
    return route_through((lat, -100.0), (lat, east_end), travel_s=travel_s)


def candidates(*routes, source="provider"):
    return [CandidateRoute(route, source) for route in routes]


def times(selected):
    return [c.route.travel_s for c in selected]


# select_distinct ---------------------------------------------------------------------------


def test_three_separate_routes_within_25_percent_are_all_kept_fastest_first():
    chosen = select_distinct(candidates(lane(20, 120), lane(0, 100), lane(10, 110)))

    assert times(chosen) == [100, 110, 120]


def test_only_three_are_kept_and_they_are_the_fastest_distinct_ones():
    chosen = select_distinct(candidates(*(lane(10 * i, 100 + 4 * i) for i in range(5))))

    assert times(chosen) == [100, 104, 108]


@pytest.mark.parametrize(
    ("slowest", "kept"),
    [
        (125, 3),  # exactly 25% longer is allowed
        (126, 3),  # allowed once the limit loosens to 40%
        (140, 3),  # exactly 40%
        (141, 3),  # allowed once the limit loosens to 60%
        (160, 3),  # exactly 60%
        (161, 2),  # beyond every limit
    ],
)
def test_the_time_limit_loosens_from_25_to_40_to_60_percent(slowest, kept):
    chosen = select_distinct(candidates(lane(0, 100), lane(10, 105), lane(20, slowest)))

    assert len(chosen) == kept


def test_a_route_that_needs_a_looser_limit_does_not_displace_a_tighter_one():
    # At 25% the first two routes qualify, and the 130 s route only joins at 40%.
    chosen = select_distinct(candidates(lane(0, 100), lane(10, 110), lane(20, 130)))

    assert times(chosen) == [100, 110, 130]


def test_a_route_sharing_most_of_its_road_is_rejected_and_a_less_shared_one_is_kept():
    fastest = lane(0, 100)
    # The same road for the first 90% of the way, then a detour 5 km north.
    mostly_same = route_through(
        (40.0, -100.0), (40.0, -98.2), (40.045, -98.1), (40.0, -98.0), travel_s=105
    )
    # The same road for the first 30% only.
    barely_same = route_through(
        (40.0, -100.0), (40.0, -99.4), (40.045, -99.0), (40.0, -98.0), travel_s=110
    )

    chosen = select_distinct(candidates(fastest, mostly_same, barely_same))

    assert times(chosen) == [100, 110]


def test_a_candidate_that_contains_the_kept_route_is_rejected():
    # The kept route lies wholly inside the longer one. That is shared from the kept route's side
    # only, so both directions have to be checked.
    short = route_through((40.0, -100.0), (40.0, -99.0), travel_s=100)
    long = route_through((40.0, -100.0), (40.0, -97.0), travel_s=110)

    assert times(select_distinct(candidates(short, long))) == [100]


def test_identical_routes_collapse_into_one():
    chosen = select_distinct(candidates(lane(0, 100), lane(0, 100), lane(0, 101)))

    assert times(chosen) == [100]


def test_the_fastest_route_comes_first_whatever_the_input_order():
    chosen = select_distinct(candidates(lane(20, 120), lane(10, 110), lane(0, 100)))

    assert chosen[0].route.travel_s == 100


def test_selection_keeps_each_routes_source():
    provider = candidates(lane(0, 100))
    generated = candidates(lane(10, 110), source="generated")

    chosen = select_distinct([*provider, *generated])

    assert [c.source for c in chosen] == ["provider", "generated"]


# find_routes -------------------------------------------------------------------------------


class FakeRouter:
    """Stands in for TomTom: `plain` without a via point, `via_route` builds the others."""

    def __init__(self, plain, via_route=None, fail_via=None):
        self.plain = plain
        self.via_route = via_route or self.bend_through_via
        self.fail_via = fail_via or (lambda via: None)
        self.calls = []

    def __call__(self, origin, destination, gross_lb, *, via=None, max_alternatives=5, **_):
        self.calls.append((via, max_alternatives))
        if via is None:
            return self.plain
        self.fail_via(via)
        return [self.via_route(origin, via, destination)]

    @staticmethod
    def bend_through_via(origin, via, destination):
        return route_through(origin, via, destination)

    @property
    def via_calls(self):
        return [via for via, _ in self.calls if via is not None]


def test_three_good_provider_routes_need_no_generation():
    router = FakeRouter([lane(0, 100), lane(10, 110), lane(20, 120)])

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert len(router.calls) == 1
    assert [c.source for c in result.routes] == ["provider"] * 3
    assert result.fewer_than_three is False


def test_a_looser_time_limit_is_tried_before_anything_is_generated():
    router = FakeRouter([lane(0, 100), lane(10, 135), lane(20, 150)])

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert len(router.calls) == 1
    assert len(result.routes) == 3
    assert result.fewer_than_three is False


def test_missing_routes_are_generated_through_side_waypoints_and_labelled():
    # Only one route comes back, along the straight line, at 25 m/s like the fake generated ones.
    router = FakeRouter([lane(0, None)])

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert [c.source for c in result.routes] == ["provider", "generated", "generated"]
    assert result.fewer_than_three is False
    # One request for the main routes, then one per side at the middle of the route.
    assert len(router.calls) == 3
    north, south = sorted(router.via_calls)[::-1]
    assert north[0] > 40.0 > south[0]
    # Each waypoint is 15% of the straight-line trip from the route, and asks for one route.
    mid = (40.0, -99.0)
    assert haversine_m(north, mid) == pytest.approx(
        0.15 * haversine_m(ORIGIN, DESTINATION), rel=0.02
    )
    assert {max_alternatives for via, max_alternatives in router.calls if via} == {0}


def test_more_waypoints_are_tried_only_when_the_first_pair_is_not_enough():
    def refuse_north(via):
        if via[0] > 40.0:
            raise NoRouteFound

    router = FakeRouter([lane(0, None)], fail_via=refuse_north)

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    # 1 main request, 2 at the middle of the route, then 4 at a third and two thirds.
    assert len(router.calls) == 7
    assert len(result.routes) == 3
    assert result.routes[0].source == "provider"
    assert all(c.source == "generated" for c in result.routes[1:])


def test_a_waypoint_that_causes_a_detour_is_moved_closer_and_tried_again():
    def double_back_when_far(origin, via, destination):
        far = haversine_m(via, (40.0, via[1])) > 15_000
        if far:  # out to the waypoint, back the same way, then on to the destination
            return route_through(origin, via, origin, destination)
        return route_through(origin, via, destination)

    router = FakeRouter([lane(0, None)], via_route=double_back_when_far)

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    # The first attempts were 0.15 * 171 km = 25 km away. The retries are half as far.
    distances = sorted(round(haversine_m(v, (40.0, v[1])) / 1000) for v in router.via_calls)
    assert distances == [13, 13, 26, 26]
    assert [c.source for c in result.routes] == ["provider", "generated", "generated"]


def test_a_waypoint_that_still_causes_a_detour_after_one_retry_is_dropped():
    def always_double_back(origin, via, destination):
        return route_through(origin, via, origin, destination)

    router = FakeRouter([lane(0, None)], via_route=always_double_back)

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert [c.source for c in result.routes] == ["provider"]
    assert result.fewer_than_three is True
    # 1 main, then 2 waypoints with 1 retry each, then 4 waypoints with 1 retry each.
    assert len(router.calls) == 1 + 4 + 8


def test_when_nothing_can_be_generated_the_provider_routes_are_returned_and_flagged():
    def refuse(via):
        raise ProviderUnavailable("routing")

    router = FakeRouter([lane(0, 100), lane(10, 110)], fail_via=refuse)

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert len(result.routes) == 2
    assert result.fewer_than_three is True


def test_generated_routes_that_are_far_too_slow_are_not_used():
    def slow(origin, via, destination):
        return route_through(origin, via, destination, travel_s=100_000)

    router = FakeRouter([lane(0, None)], via_route=slow)

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert len(result.routes) == 1
    assert result.fewer_than_three is True


# The last resort: more shared road, when there are still too few routes ----------------------


def leaving_the_road_at(share: float, travel_s: float) -> ProviderRoute:
    """The same road as `lane(0, ...)` for about `share` of the way, then a bend 5 km north."""
    leaves = -100.0 + 2 * share
    return route_through(
        (40.0, -100.0),
        (40.0, leaves),
        (40.045, (leaves - 98.0) / 2),
        (40.0, -98.0),
        travel_s=travel_s,
    )


def refuse_every_waypoint(via):
    raise NoRouteFound


@pytest.mark.parametrize(
    ("shares", "kept"),
    [
        ((0.86,), [100, 101]),  # allowed at 90%
        ((0.92,), [100, 101]),  # allowed at 95%
        ((0.97,), [100]),  # beyond every limit
        ((0.92, 0.86), [100, 101, 102]),  # one joins at 90%, the other at 95%
    ],
)
def test_more_shared_road_is_allowed_as_a_last_resort(shares, kept):
    similar = [leaving_the_road_at(share, 101 + i) for i, share in enumerate(shares)]
    router = FakeRouter([lane(0, 100), *similar], fail_via=refuse_every_waypoint)

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert times(result.routes) == kept
    assert result.fewer_than_three is (len(kept) < 3)


def test_generated_routes_are_preferred_to_ones_that_share_more_road():
    similar = leaving_the_road_at(0.86, lane(0, None).travel_s + 1)
    router = FakeRouter([lane(0, None), similar])

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert [c.source for c in result.routes] == ["provider", "generated", "generated"]


def test_a_route_that_shares_more_road_never_replaces_a_distinct_one():
    """Two faster look-alikes would fill all three places if the choice started over at 90%."""
    south = route_through(
        (40.0, -100.0), (40.0, -98.28), (39.955, -98.14), (40.0, -98.0), travel_s=102
    )
    distinct = lane(20, 150)
    router = FakeRouter(
        [lane(0, 100), leaving_the_road_at(0.86, 101), south, distinct],
        fail_via=refuse_every_waypoint,
    )

    result = find_routes(ORIGIN, DESTINATION, 70_000, fetch=router)

    assert times(result.routes) == [100, 101, 150]
    assert result.fewer_than_three is False


@pytest.mark.parametrize("error", [NoRouteFound(), ProviderUnavailable("routing")])
def test_a_failure_of_the_main_request_is_not_hidden(error):
    def failing(*args, **kwargs):
        raise error

    with pytest.raises(type(error)):
        find_routes(ORIGIN, DESTINATION, 70_000, fetch=failing)
