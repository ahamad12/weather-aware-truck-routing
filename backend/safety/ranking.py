"""Summarise routes by risk and recommend one.

Routes are compared rule by rule, in the brief's order. A later rule is used
only when every earlier rule ties, so saved time never buys back risk.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass, replace
from itertools import pairwise

from .risk import RiskLevel


@dataclass(frozen=True)
class ScoredCheckpoint:
    mile: float
    level: RiskLevel


@dataclass(frozen=True)
class RouteSummary:
    route_id: str
    travel_minutes: float
    miles_by_level: dict[RiskLevel, float]
    # The last checkpoint's level, and the miles of `miles_by_level` that it stands for.
    destination_level: RiskLevel = RiskLevel.LOW
    destination_miles: float = 0.0

    def without_destination(self) -> "RouteSummary":
        miles = dict(self.miles_by_level)
        miles[self.destination_level] -= self.destination_miles
        return replace(self, miles_by_level=miles, destination_miles=0.0)

    @property
    def total_miles(self) -> float:
        return sum(self.miles_by_level.values())

    @property
    def average_risk(self) -> float:
        """Mile-weighted mean, from 1 (all Low) to 5 (all No Travel)."""
        weighted = sum(level * miles for level, miles in self.miles_by_level.items())
        return weighted / self.total_miles

    @property
    def is_drivable(self) -> bool:
        return self.miles_by_level[RiskLevel.NO_TRAVEL] == 0


@dataclass(frozen=True)
class Recommendation:
    ranked: tuple[RouteSummary, ...]
    recommended: RouteSummary | None
    reason: str


def summarise_route(
    route_id: str, travel_minutes: float, checkpoints: Sequence[ScoredCheckpoint]
) -> RouteSummary:
    """Each checkpoint covers the road halfway to its neighbours, so the miles
    at each level add up to the route length."""
    miles = [checkpoint.mile for checkpoint in checkpoints]
    if len(miles) < 2 or miles[0] != 0:
        raise ValueError("checkpoints must include the origin (mile 0) and destination")
    if any(later <= earlier for earlier, later in pairwise(miles)):
        raise ValueError("checkpoints must be in order along the route")

    miles_by_level = dict.fromkeys(RiskLevel, 0.0)
    for here, following in pairwise(checkpoints):
        half_gap = (following.mile - here.mile) / 2
        miles_by_level[here.level] += half_gap
        miles_by_level[following.level] += half_gap
    return RouteSummary(
        route_id,
        travel_minutes,
        miles_by_level,
        destination_level=checkpoints[-1].level,
        destination_miles=(miles[-1] - miles[-2]) / 2,
    )


def recommend(routes: Sequence[RouteSummary]) -> Recommendation:
    if not routes:
        raise ValueError("at least one route is required")

    compared, shared = _compared(routes)
    ranked = tuple(sorted(routes, key=lambda route: _ranking_key(compared[route.route_id])))
    best = ranked[0]
    if not best.is_drivable:
        return Recommendation(
            ranked=ranked,
            recommended=None,
            reason="Do not drive: every route crosses No Travel weather.",
        )
    reason = _explain([compared[route.route_id] for route in ranked])
    if shared and len(ranked) > 1:
        reason += (
            " Every route meets the same weather at the destination, so that last stretch is left"
            " out of the comparison."
        )
    return Recommendation(ranked, best, reason)


def _compared(routes: Sequence[RouteSummary]) -> tuple[dict[str, RouteSummary], bool]:
    """The miles each route is ranked on, and whether the destination was left out.

    The last checkpoint stands for half of whatever is left over after the last whole interval, so
    routes ending in the same weather would differ only by their length. When they all do, that
    stretch is not compared. Low needs no correction, and No Travel is never set aside.
    """
    levels = {route.destination_level for route in routes}
    shared = len(levels) == 1 and RiskLevel.LOW < min(levels) < RiskLevel.NO_TRAVEL
    return {
        route.route_id: route.without_destination() if shared else route for route in routes
    }, shared


def _ranking_key(route: RouteSummary) -> tuple:
    """Miles compare to the nearest mile and average risk to three decimals, so
    noise never decides. Any No Travel stretch, however short, still counts."""
    return (*_risk_key(route), route.travel_minutes, route.route_id)


def _risk_key(route: RouteSummary) -> tuple:
    miles = route.miles_by_level
    return (
        not route.is_drivable,
        _nearest(miles[RiskLevel.NO_TRAVEL]),
        _nearest(miles[RiskLevel.SEVERE]),
        _nearest(miles[RiskLevel.HIGH]),
        _nearest(route.average_risk * 1000),
    )


def _explain(ranked: Sequence[RouteSummary]) -> str:
    """Why the first route won: the first rule on which it beats the fastest route."""
    best = ranked[0]
    if len(ranked) == 1:
        return "This is the only route found."
    # Of equally fast routes this is the best ranked one, as `min` keeps the first.
    fastest = min(ranked, key=lambda route: route.travel_minutes)
    if fastest is best:
        if any(_risk_key(other) == _risk_key(best) for other in ranked[1:]):
            return "Tied for the lowest weather risk, and no other route is faster."
        return "Lowest weather risk, and no other route is faster."

    extra_minutes = _nearest(best.travel_minutes - fastest.travel_minutes)
    extra = _duration(extra_minutes) if extra_minutes else "Less than a minute"
    return f"{extra} longer than the fastest route, but {_benefit(best, fastest)}."


def _benefit(best: RouteSummary, fastest: RouteSummary) -> str:
    if not fastest.is_drivable:
        return _avoids(fastest.miles_by_level[RiskLevel.NO_TRAVEL], "No Travel")
    for level in (RiskLevel.SEVERE, RiskLevel.HIGH):
        avoided = _nearest(fastest.miles_by_level[level]) - _nearest(best.miles_by_level[level])
        if avoided > 0:
            return _avoids(avoided, level.name.title())
    # Average risk decided. Moderate miles say it best, when there are fewer of them.
    moderate = fastest.miles_by_level[RiskLevel.MODERATE] - best.miles_by_level[RiskLevel.MODERATE]
    if _nearest(moderate) > 0:
        return _avoids(moderate, "Moderate")
    averages = f"{best.average_risk:.3f} against {fastest.average_risk:.3f}"
    return f"has a lower average risk ({averages} of 5)"


def _avoids(miles: float, name: str) -> str:
    count = max(1, _nearest(miles))
    return f"avoids {count} {name} mile{'' if count == 1 else 's'}"


def _duration(minutes: int) -> str:
    hours, minutes = divmod(minutes, 60)
    parts = [f"{hours} h"] * bool(hours) + [f"{minutes} min"] * bool(minutes)
    return " ".join(parts)


def _nearest(value: float) -> int:
    """Round halves up; the built-in round() sends 0.5 to 0 and 1.5 to 2."""
    return math.floor(value + 0.5)
