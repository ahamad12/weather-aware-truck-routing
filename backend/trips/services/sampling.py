"""Place checkpoints every 10/25/50 miles and compute each one's ETA (R10)."""

import logging
from bisect import bisect_right
from datetime import datetime, timedelta

from providers.errors import ProviderUnavailable
from providers.types import ProviderRoute

from ..domain import PlannedCheckpoint
from .geometry import cumulative_distances_m, point_at_distance

logger = logging.getLogger(__name__)

METRES_PER_MILE = 1609.344
# A checkpoint this close to the destination is not worth a place of its own.
SAME_PLACE_M = 1.0


def place_checkpoints(
    route: ProviderRoute, interval_miles: float, departure_utc: datetime
) -> list[PlannedCheckpoint]:
    """Checkpoints at mile 0, every `interval_miles`, and the destination, each with its ETA.

    Miles are measured by the route's own length, and the ETA at each is the route's own travel
    time there, taken from its progress marks. So the first ETA is the departure and the last is the
    departure plus the route's travel time, and the miles always run from 0 to the route length with
    no two alike, which is what the risk summary needs.

    Raises `ProviderUnavailable` if the routing service's progress marks contradict each other.
    """
    if interval_miles <= 0:
        raise ValueError("interval_miles must be positive")
    if departure_utc.tzinfo is None:
        raise ValueError("departure_utc must have a time zone")

    cumulative = cumulative_distances_m(route.points, route.distance_m)
    clock = _TravelClock(route)

    # Interior miles are exact multiples of the interval, not converted from metres and back,
    # which can leave 225 as 224.99999999999997.
    miles = [0.0]
    k = 1
    while k * interval_miles * METRES_PER_MILE < route.distance_m - SAME_PLACE_M:
        miles.append(k * interval_miles)
        k += 1
    miles.append(route.distance_m / METRES_PER_MILE)

    checkpoints = []
    for mile in miles:
        distance_m = min(mile * METRES_PER_MILE, route.distance_m)
        lat, lon = point_at_distance(route.points, cumulative, distance_m)
        eta = departure_utc + timedelta(seconds=clock.seconds_at(distance_m))
        checkpoints.append(PlannedCheckpoint(mile, lat, lon, eta))
    return checkpoints


class _TravelClock:
    """Seconds since departure at any distance along a route, from its progress marks."""

    def __init__(self, route: ProviderRoute):
        # The route's own totals set both ends, whatever the first and last marks say.
        anchors = [(0.0, 0.0)]
        for mark in route.progress:
            if not 0 < mark.distance_m < route.distance_m:
                continue
            last_distance, last_seconds = anchors[-1]
            if mark.travel_s < last_seconds:
                raise _bad_marks("go backwards in time")
            if mark.distance_m > last_distance:
                anchors.append((mark.distance_m, mark.travel_s))
        if route.travel_s < anchors[-1][1]:
            raise _bad_marks("run past the route's travel time")
        anchors.append((route.distance_m, route.travel_s))
        self._distances = [d for d, _ in anchors]
        self._seconds = [s for _, s in anchors]

    def seconds_at(self, distance_m: float) -> float:
        i = min(bisect_right(self._distances, distance_m) - 1, len(self._distances) - 2)
        d0, d1 = self._distances[i], self._distances[i + 1]
        s0, s1 = self._seconds[i], self._seconds[i + 1]
        return s0 + (s1 - s0) * (distance_m - d0) / (d1 - d0)


def _bad_marks(problem: str) -> ProviderUnavailable:
    """The routing service sent times no ETA can be read from. That is its fault, not a bug here."""
    logger.warning("The route's progress marks %s", problem)
    return ProviderUnavailable("routing")
