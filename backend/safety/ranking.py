"""Summarise routes by risk and recommend one.

Routes are compared rule by rule, in the brief's order. A later rule is used
only when every earlier rule ties, so saved time never buys back risk.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass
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
    return RouteSummary(route_id, travel_minutes, miles_by_level)


def recommend(routes: Sequence[RouteSummary]) -> Recommendation:
    if not routes:
        raise ValueError("at least one route is required")

    ranked = tuple(sorted(routes, key=_ranking_key))
    best = ranked[0]
    if not best.is_drivable:
        return Recommendation(
            ranked=ranked,
            recommended=None,
            reason="Do not drive: every route crosses No Travel weather.",
        )
    return Recommendation(ranked, best, _explain(best, ranked))


def _ranking_key(route: RouteSummary) -> tuple:
    """Miles compare to the nearest mile and average risk to three decimals, so
    noise never decides. Any No Travel stretch, however short, still counts."""
    miles = route.miles_by_level
    return (
        not route.is_drivable,
        _nearest(miles[RiskLevel.NO_TRAVEL]),
        _nearest(miles[RiskLevel.SEVERE]),
        _nearest(miles[RiskLevel.HIGH]),
        _nearest(route.average_risk * 1000),
        route.travel_minutes,
        route.route_id,
    )


def _explain(best: RouteSummary, ranked: Sequence[RouteSummary]) -> str:
    fastest = min(ranked, key=lambda route: route.travel_minutes)
    extra_minutes = _nearest(best.travel_minutes - fastest.travel_minutes)
    if extra_minutes == 0:
        return "Lowest weather risk, and no other route is faster."

    benefit = "has a lower average risk"
    for level in (RiskLevel.NO_TRAVEL, RiskLevel.SEVERE, RiskLevel.HIGH, RiskLevel.MODERATE):
        avoided = fastest.miles_by_level[level] - best.miles_by_level[level]
        if _nearest(avoided) > 0 or (level == RiskLevel.NO_TRAVEL and avoided > 0):
            name = level.name.replace("_", " ").title()
            count = max(1, _nearest(avoided))
            benefit = f"avoids {count} {name} mile{'' if count == 1 else 's'}"
            break
    return f"{_duration(extra_minutes)} longer than the fastest route, but {benefit}."


def _duration(minutes: int) -> str:
    hours, minutes = divmod(minutes, 60)
    parts = [f"{hours} h"] * bool(hours) + [f"{minutes} min"] * bool(minutes)
    return " ".join(parts)


def _nearest(value: float) -> int:
    """Round halves up; the built-in round() sends 0.5 to 0 and 1.5 to 2."""
    return math.floor(value + 0.5)
