"""Keep three distinct routes, generating extras when the provider returns fewer.

The order, from requirement R8: take the routing service's own routes first, loosening the time
limit from 25% to 40% to 60% longer than the fastest. Only if that still leaves fewer than three
do we generate routes through side waypoints, and the same tests apply to them. If there are still
fewer than three, routes that share more of their road are added, up to 90% and then 95%.
"""

import logging
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

from providers.errors import ProviderError
from providers.routing import fetch_truck_routes
from providers.types import LatLon, ProviderRoute

from ..domain import CandidateRoute, RouteSet
from .geometry import haversine_m, offset_point, shared_fraction

logger = logging.getLogger(__name__)

MAX_ROUTES = 3
# A route may take this much longer than the fastest. Later values are used only when needed.
TIME_LIMITS = (0.25, 0.40, 0.60)
# A route may share at most this much of its road with each route already kept.
MAX_SHARED_ROAD = 0.80
# The last resort, tried in turn when there are still too few routes after generating some.
LAST_RESORT_SHARED_ROAD = (0.90, 0.95)

# A side waypoint is this far from the fastest route, as a share of the straight-line trip.
SIDE_OFFSET_SHARE = 0.15
# Where along the fastest route to put waypoints. The middle goes first, on both sides, and the
# rest are tried only if that did not give three routes, to save requests.
WAYPOINT_WAVES = ((0.5,), (1 / 3, 2 / 3))
# A generated route whose way in and way out share more than this made a detour to the waypoint.
DETOUR_SHARED_ROAD = 0.20

Fetch = Callable[..., list[ProviderRoute]]


def find_routes(
    origin: LatLon,
    destination: LatLon,
    gross_lb: float,
    *,
    fetch: Fetch = fetch_truck_routes,
) -> RouteSet:
    """Up to three distinct routes, fastest first.

    Raises the provider's errors if the main request fails. A failed side-waypoint request only
    skips that waypoint.
    """
    candidates = [CandidateRoute(r, "provider") for r in fetch(origin, destination, gross_lb)]
    kept = select_distinct(candidates)

    offset_m = SIDE_OFFSET_SHARE * haversine_m(origin, destination)
    for fractions in WAYPOINT_WAVES:
        if len(kept) >= MAX_ROUTES:
            break
        candidates += _generate(fetch, origin, destination, gross_lb, kept[0], fractions, offset_m)
        kept = select_distinct(candidates)

    for max_shared_road in LAST_RESORT_SHARED_ROAD:
        if len(kept) >= MAX_ROUTES:
            break
        kept = select_distinct(candidates, max_shared_road=max_shared_road, already_kept=kept)

    return RouteSet(routes=tuple(kept), fewer_than_three=len(kept) < MAX_ROUTES)


def select_distinct(
    candidates: Sequence[CandidateRoute],
    time_limits: Sequence[float] = TIME_LIMITS,
    max_routes: int = MAX_ROUTES,
    max_shared_road: float = MAX_SHARED_ROAD,
    already_kept: Sequence[CandidateRoute] = (),
) -> list[CandidateRoute]:
    """Pick up to `max_routes` routes that differ enough, fastest first.

    The fastest route is always kept. The others are taken in order of time if they are within the
    time limit and share at most `max_shared_road` of their road with every route kept so far, in
    either direction. The next time limit is tried only when there are still too few routes.

    Routes in `already_kept`, chosen by an earlier call on the same candidates, always stay, so a
    looser overlap limit only adds routes and never replaces a more distinct one.
    """
    by_time = sorted(candidates, key=lambda c: c.route.travel_s)
    if not by_time:
        return []

    shared: dict[tuple[int, int], float] = {}

    def share(i: int, j: int) -> float:
        # How much of route i runs along route j. The same answer for any time limit, so keep it.
        if (i, j) not in shared:
            shared[i, j] = shared_fraction(by_time[i].route.points, by_time[j].route.points)
        return shared[i, j]

    def overlaps(i: int, j: int) -> bool:
        return max(share(i, j), share(j, i)) > max_shared_road

    # The fastest route, plus any chosen earlier.
    fixed = [i for i, c in enumerate(by_time) if i == 0 or any(c is k for k in already_kept)]
    kept = fixed
    for limit in time_limits:
        kept = list(fixed)
        longest_allowed = by_time[0].route.travel_s * (1 + limit)
        for i in range(1, len(by_time)):
            if len(kept) == max_routes:
                break
            if by_time[i].route.travel_s > longest_allowed:
                break  # sorted by time, so every later route is slower still
            if i not in kept and not any(overlaps(i, j) for j in kept):
                kept.append(i)
        if len(kept) == max_routes:
            break
    return [by_time[i] for i in sorted(kept)]


def _generate(
    fetch: Fetch,
    origin: LatLon,
    destination: LatLon,
    gross_lb: float,
    fastest: CandidateRoute,
    fractions: Sequence[float],
    offset_m: float,
) -> list[CandidateRoute]:
    """Routes through a point beside the fastest route, on each side, at each fraction."""
    jobs = [(fraction, side) for fraction in fractions for side in ("left", "right")]
    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        results = pool.map(
            lambda job: _route_through_side_point(
                fetch, origin, destination, gross_lb, fastest.route, job[0], job[1], offset_m
            ),
            jobs,
        )
        return [route for route in results if route is not None]


def _route_through_side_point(
    fetch: Fetch,
    origin: LatLon,
    destination: LatLon,
    gross_lb: float,
    fastest: ProviderRoute,
    fraction: float,
    side: Literal["left", "right"],
    offset_m: float,
) -> CandidateRoute | None:
    """One generated route, or None. If the first waypoint makes a detour, try one half as far."""
    for distance in (offset_m, offset_m / 2):
        via = offset_point(fastest.points, fraction, distance, side)
        try:
            route = fetch(origin, destination, gross_lb, via=via, max_alternatives=0)[0]
        except ProviderError:
            # The waypoint may be in water or off the map, or the service may be busy.
            logger.info("Skipping a side waypoint: the routing service gave no route")
            return None
        if not _makes_detour(route.points, via):
            return CandidateRoute(route, "generated")
    return None


def _makes_detour(points: Sequence[LatLon], via: LatLon) -> bool:
    """True if the route goes out to the waypoint and comes back the same way."""
    nearest = min(range(len(points)), key=lambda i: haversine_m(points[i], via))
    if nearest in (0, len(points) - 1):
        return True  # the route barely reaches the waypoint, so it is not a route through it
    way_in, way_out = points[: nearest + 1], points[nearest:]
    shared = max(shared_fraction(way_in, way_out), shared_fraction(way_out, way_in))
    return shared > DETOUR_SHARED_ROAD
